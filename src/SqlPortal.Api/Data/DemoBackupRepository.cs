using SqlPortal.Api.Models;

namespace SqlPortal.Api.Data;

public sealed class DemoBackupRepository(TimeProvider clock) : IBackupRepository
{
    private static readonly BackupInventory[] Inventory =
    [
        new(@"DEZANT101V\KATHI", "AcurtimeDB", "PROD", "Cluster", "Enterprise"),
        new(@"DEZANT101V\KATHI", "model", "PROD", "Cluster", "Enterprise"),
        new("DEZANT101V", "Archiv", "PROD", "Standalone", "Standard"),
        new("DEZANT102V", "Test123", "DEV", "Standalone", "Standard"),
        new("SQL-DEV03", "Reporting", "DEV", "Standalone", "Developer")
    ];

    private static readonly BackupRule[] Rules =
    [
        new(null, null, null, null, null, null, "FULL", 336, "FULL max. 2 Wochen"),
        new("PROD", null, null, null, null, null, "FULL", 192, "PROD · FULL max. 8 Tage"),
        new("PROD", null, null, null, null, "User", "LOG", 1, "Stündliche Logs"),
        new(null, null, null, null, "model", "System", "LOG", null, "Systemdatenbank")
    ];

    private readonly DateTimeOffset _collected = clock.GetUtcNow().AddMinutes(-5);

    private IEnumerable<BackupRun> Runs(string database)
    {
        BackupRun Run(string type, int minutes, string? error = null, bool copy = false)
        {
            var end = _collected.AddMinutes(-minutes);
            var size = type == "LOG" ? 0.19m : type == "DIFF" ? 2.11m : 830m;
            return new BackupRun(type, error is null ? "SUCCESS" : "FAILED", end.AddSeconds(-9), end,
                _collected, 9m, error is null ? size : null, error is null ? size / 2 : null, copy,
                $@"\\backup\sql\{database}\{type}\{database}_{end:yyyyMMdd_HHmmss}.{(type == "LOG" ? "trn" : "bak")}",
                error is null ? null : 3201, error, $"Backup {type}", "msdb", minutes);
        }

        if (database == "Reporting") yield break;
        yield return Run("FULL", database == "Archiv" ? 14400 : 2880, copy: database == "AcurtimeDB");
        if (database == "model") yield break;
        yield return Run("DIFF", 720);
        if (database == "AcurtimeDB") yield return Run("DIFF", 90, "Das Sicherungsgerät konnte nicht geöffnet werden.");
        for (var i = 0; i < 32; i++) yield return Run("LOG", 15 * i);
    }

    public Task<IReadOnlyList<BackupServer>> GetServersAsync(int? historyDays, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        var since = now.AddDays(-(historyDays ?? 0));
        var totals = Inventory.SelectMany(db => Runs(db.DatabaseName).GroupBy(run => run.BackupType).Select(group =>
        {
            var period = group.Where(run => historyDays is null || run.EndTimeUtc >= since).ToArray();
            return new BackupTotals(db.SqlInstance, db.DatabaseName, group.Key,
                period.Count(run => run.Status == "SUCCESS"), period.Count(run => run.Status != "SUCCESS"),
                group.Where(run => run.Status == "SUCCESS").Max(run => run.EndTimeUtc), _collected);
        }));
        return Task.FromResult(BackupEvaluation.Evaluate(Inventory, totals, Rules, Array.Empty<BackupExcludedServer>(), now));
    }

    public Task<PagedResult<BackupRun>> GetHistoryAsync(BackupHistoryQuery query, CancellationToken cancellationToken)
    {
        var rows = Inventory.Where(db => db.SqlInstance == query.SqlInstance && db.DatabaseName == query.DatabaseName)
            .SelectMany(db => Runs(db.DatabaseName))
            .Where(run => query.BackupType is null || run.BackupType == query.BackupType)
            .OrderByDescending(run => run.StartTimeUtc).ToArray();
        return Task.FromResult(new PagedResult<BackupRun>(
            rows.Skip(query.Offset).Take(BackupHistoryQuery.PageSize).ToArray(), query.Page, BackupHistoryQuery.PageSize, rows.Length));
    }
}
