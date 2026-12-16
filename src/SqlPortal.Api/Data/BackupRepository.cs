using Dapper;
using Microsoft.Data.SqlClient;
using SqlPortal.Api.Models;

namespace SqlPortal.Api.Data;

public sealed class BackupRepository(IConfiguration configuration, TimeProvider clock) : IBackupRepository
{
    private readonly string _connectionString = configuration.GetConnectionString("PortalDatabase")
        ?? throw new InvalidOperationException("ConnectionStrings:PortalDatabase is required in SqlServer mode.");

    private const string InventorySql = """
        WITH Inventory AS (
            SELECT names.SqlInstance, DatabaseName = TRIM(v.sqldb_name), v.description, v.sqlserverskuname, v.scan_date,
                rn = ROW_NUMBER() OVER (PARTITION BY names.SqlInstance, TRIM(v.sqldb_name) ORDER BY v.scan_date DESC)
            FROM dbo.v_SQLPortalDataOverview v
            CROSS APPLY (SELECT HostName = UPPER(TRIM(v.hostname)), InstanceName = UPPER(TRIM(v.sqlserverinstance))) raw
            CROSS APPLY (SELECT SqlInstance = CASE
                WHEN raw.InstanceName IS NULL OR raw.InstanceName IN ('', 'MSSQLSERVER', raw.HostName) THEN raw.HostName
                WHEN RIGHT(raw.InstanceName, 12) = N'\MSSQLSERVER' THEN LEFT(raw.InstanceName, LEN(raw.InstanceName) - 12)
                WHEN CHARINDEX(N'\', raw.InstanceName) > 0 THEN raw.InstanceName
                ELSE CONCAT(raw.HostName, N'\', raw.InstanceName) END) names
            WHERE NULLIF(TRIM(v.sqldb_name), '') IS NOT NULL AND NULLIF(raw.HostName, '') IS NOT NULL
        ),
        Classification AS (
            SELECT names.SqlInstance, c.Environment, c.ServerType,
                rn = ROW_NUMBER() OVER (PARTITION BY names.SqlInstance ORDER BY c.EvaluatedAt DESC)
            FROM dbo.ComplianceResults c
            CROSS APPLY (SELECT HostName = UPPER(TRIM(c.SqlServer)), InstanceName = UPPER(TRIM(c.SqlInstance))) raw
            CROSS APPLY (SELECT SqlInstance = CASE
                WHEN raw.InstanceName IS NULL OR raw.InstanceName IN ('', 'MSSQLSERVER', raw.HostName) THEN raw.HostName
                WHEN RIGHT(raw.InstanceName, 12) = N'\MSSQLSERVER' THEN LEFT(raw.InstanceName, LEN(raw.InstanceName) - 12)
                WHEN CHARINDEX(N'\', raw.InstanceName) > 0 THEN raw.InstanceName
                ELSE CONCAT(raw.HostName, N'\', raw.InstanceName) END) names
        )
        SELECT i.SqlInstance, i.DatabaseName,
            Environment = COALESCE(NULLIF(UPPER(TRIM(c.Environment)), ''),
                CASE WHEN marker.pos > 0 AND boundary.pos > marker.pos
                    THEN UPPER(TRIM(SUBSTRING(i.description, marker.pos + 1, boundary.pos - marker.pos - 1))) END),
            ClusterType = COALESCE(NULLIF(TRIM(c.ServerType), ''), CASE
                WHEN UPPER(i.description) LIKE '%SQL CLUSTER%' THEN 'Cluster'
                WHEN UPPER(i.description) LIKE '%STANDALONE%' THEN 'Standalone' END),
            Edition = COALESCE(edition.Label, TRIM(i.sqlserverskuname))
        FROM Inventory i
        LEFT JOIN Classification c ON c.SqlInstance = i.SqlInstance AND c.rn = 1
        CROSS APPLY (SELECT pos = CHARINDEX('#', i.description)) marker
        CROSS APPLY (SELECT pos = CHARINDEX('#', i.description, marker.pos + 1)) boundary
        OUTER APPLY (SELECT TOP (1) Label FROM (VALUES ('Enterprise'), ('Standard'), ('Developer'),
            ('Express'), ('Web'), ('Evaluation')) labels(Label)
            WHERE UPPER(i.sqlserverskuname) LIKE '%' + UPPER(Label) + '%') edition
        WHERE i.rn = 1
        ORDER BY i.scan_date DESC;

        SELECT Environment, ClusterType, Edition, SqlInstance, DatabaseName, DatabaseType, BackupType, MaxAgeHours, Description
        FROM dbo.BackupRules;
        """;

    // Cluster nodes whose backups run on the partner (SEC). They stay visible but are exempt.
    private const string ExcludedSql = """
        IF OBJECT_ID('dbo.BackupExcludedServers') IS NOT NULL
            SELECT SqlInstance, Reason FROM dbo.BackupExcludedServers
            WHERE NULLIF(TRIM(SqlInstance), '') IS NOT NULL;
        ELSE
            SELECT SqlInstance = CAST(NULL AS nvarchar(256)), Reason = CAST(NULL AS nvarchar(400)) WHERE 1 = 0;
        """;

    // A source can send the same run in successive collections. Keep unidentifiable rows individually.
    private const string ReportCte = """
        WITH Reports AS (
            SELECT r.*, names.InstanceKey, names.TypeKey, names.DbKey,
                rn = ROW_NUMBER() OVER (
                    PARTITION BY names.InstanceKey, names.DbKey, names.TypeKey, r.Source, r.SourceId, r.StartTime
                    ORDER BY r.CollectedAt DESC, r.EndTime DESC, r.Status)
            FROM dbo.BackupReport r
            CROSS APPLY (SELECT InstanceKey = CASE
                    WHEN RIGHT(UPPER(TRIM(r.SqlInstance)), 12) = N'\MSSQLSERVER'
                        THEN LEFT(UPPER(TRIM(r.SqlInstance)), LEN(TRIM(r.SqlInstance)) - 12)
                    ELSE UPPER(TRIM(r.SqlInstance)) END,
                DbKey = TRIM(r.DatabaseName), TypeKey = UPPER(TRIM(r.BackupType))) names
            WHERE names.InstanceKey <> '' AND names.DbKey <> '' AND names.TypeKey IN ('LOG','DIFF','FULL')
        """;

    private const string RunsCte = """

        ), Runs AS (
            SELECT *, RunTime = COALESCE(EndTime, StartTime), Outcome = NULLIF(UPPER(TRIM(Status)), '')
            FROM Reports WHERE rn = 1 OR SourceId IS NULL OR Source IS NULL
        )

        """;

    public async Task<IReadOnlyList<BackupServer>> GetServersAsync(int? historyDays, CancellationToken cancellationToken)
    {
        const string sql = InventorySql + "\n" + ReportCte + RunsCte + """
            SELECT SqlInstance = InstanceKey, DatabaseName = DbKey, BackupType = TypeKey,
                Successful = COUNT(CASE WHEN Outcome = 'SUCCESS' AND (@Since IS NULL OR RunTime BETWEEN @Since AND @Now) THEN 1 END),
                Unsuccessful = COUNT(CASE WHEN Outcome <> 'SUCCESS' AND (@Since IS NULL OR RunTime BETWEEN @Since AND @Now) THEN 1 END),
                LastSuccessUtc = CAST(MAX(CASE WHEN Outcome = 'SUCCESS' THEN RunTime END) AS datetimeoffset),
                CollectedAtUtc = CAST(MAX(CollectedAt) AS datetimeoffset)
            FROM Runs
            GROUP BY InstanceKey, DbKey, TypeKey;
            """ + "\n" + ExcludedSql;
        var now = clock.GetUtcNow();
        var parameters = new { Now = now.UtcDateTime, Since = historyDays is int days ? now.UtcDateTime.AddDays(-days) : (DateTime?)null };
        await using var connection = new SqlConnection(_connectionString);
        using var grid = await connection.QueryMultipleAsync(new CommandDefinition(sql, parameters, cancellationToken: cancellationToken));
        var inventory = await grid.ReadAsync<BackupInventory>();
        var rules = await grid.ReadAsync<BackupRule>();
        var totals = await grid.ReadAsync<BackupTotals>();
        var excluded = await grid.ReadAsync<BackupExcludedServer>();
        return BackupEvaluation.Evaluate(inventory, totals, rules, excluded, now);
    }

    public async Task<PagedResult<BackupRun>> GetHistoryAsync(BackupHistoryQuery query, CancellationToken cancellationToken)
    {
        const string filtered = ReportCte + """

              AND names.InstanceKey = UPPER(@SqlInstance) AND names.DbKey = @DatabaseName
              AND (@BackupType IS NULL OR names.TypeKey = @BackupType)
            """ + RunsCte;
        const string sql = filtered + "SELECT COUNT(*) FROM Runs;\n" + filtered + """
            SELECT BackupType = TypeKey, Status = Outcome,
                StartTimeUtc = CAST(StartTime AS datetimeoffset), EndTimeUtc = CAST(EndTime AS datetimeoffset),
                CollectedAtUtc = CAST(CollectedAt AS datetimeoffset), DurationSec, SizeMB, CompressedSizeMB,
                CopyOnly, BackupPath, ErrorNumber, ErrorMessage, JobName, Source, SourceId
            FROM Runs
            ORDER BY COALESCE(StartTime, EndTime) DESC, EndTime DESC, TypeKey, Source, SourceId DESC, CollectedAt DESC, Status
            OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
            """;
        await using var connection = new SqlConnection(_connectionString);
        var parameters = new { query.SqlInstance, query.DatabaseName, query.BackupType, query.Offset, BackupHistoryQuery.PageSize };
        using var grid = await connection.QueryMultipleAsync(new CommandDefinition(sql, parameters, cancellationToken: cancellationToken));
        var count = await grid.ReadSingleAsync<int>();
        var rows = (await grid.ReadAsync<BackupRun>()).AsList();
        return new PagedResult<BackupRun>(rows, query.Page, BackupHistoryQuery.PageSize, count);
    }
}
