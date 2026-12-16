using SqlPortal.Api.Models;

namespace SqlPortal.Api.Data;

internal sealed record BackupInventory(string SqlInstance, string DatabaseName, string? Environment,
    string? ClusterType, string? Edition);

internal sealed record BackupTotals(string SqlInstance, string DatabaseName, string BackupType,
    int Successful, int Unsuccessful, DateTimeOffset? LastSuccessUtc, DateTimeOffset? CollectedAtUtc);

internal sealed record BackupRule(string? Environment, string? ClusterType, string? Edition,
    string? SqlInstance, string? DatabaseName, string? DatabaseType, string? BackupType,
    int? MaxAgeHours, string? Description)
{
    private static readonly string[] SystemDatabases = ["master", "model", "msdb", "tempdb"];

    private static bool Matches(string? selector, string? value) =>
        string.IsNullOrWhiteSpace(selector) || string.Equals(selector.Trim(), value, StringComparison.OrdinalIgnoreCase);

    // System databases (master, model, msdb, tempdb) never take LOG backups.
    // The classification derives from the database name so rules can target each group.
    internal static string Classify(string? databaseName)
    {
        var name = databaseName?.Trim();
        return !string.IsNullOrWhiteSpace(name) && SystemDatabases.Contains(name, StringComparer.OrdinalIgnoreCase)
            ? "System" : "User";
    }

    public bool AppliesTo(BackupInventory db, string type) =>
        Matches(DatabaseName, db.DatabaseName) && Matches(SqlInstance, db.SqlInstance) &&
        Matches(BackupType, type) && Matches(DatabaseType, Classify(db.DatabaseName)) &&
        Matches(Environment, db.Environment) &&
        Matches(ClusterType, db.ClusterType) && Matches(Edition, db.Edition);

    // Database exceptions take precedence over instance rules, then narrower classifications win.
    public int Priority =>
        (string.IsNullOrWhiteSpace(DatabaseName) ? 0 : 16) +
        (string.IsNullOrWhiteSpace(SqlInstance) ? 0 : 8) +
        (string.IsNullOrWhiteSpace(BackupType) ? 0 : 4) +
        (string.IsNullOrWhiteSpace(DatabaseType) ? 0 : 2) +
        (string.IsNullOrWhiteSpace(Environment) ? 0 : 1) +
        (string.IsNullOrWhiteSpace(ClusterType) ? 0 : 1) +
        (string.IsNullOrWhiteSpace(Edition) ? 0 : 1);
}

internal sealed record BackupExcludedServer(string SqlInstance, string Reason);

internal static class BackupEvaluation
{
    internal static readonly string[] Types = ["LOG", "DIFF", "FULL"];

    public static IReadOnlyList<BackupServer> Evaluate(IEnumerable<BackupInventory> inventory,
        IEnumerable<BackupTotals> totals, IEnumerable<BackupRule> rules, IEnumerable<BackupExcludedServer> excluded, DateTimeOffset now)
    {
        static (string, string) Key(string instance, string name) =>
            (instance.ToUpperInvariant(), name.ToUpperInvariant());

        var orderedRules = rules.OrderByDescending(rule => rule.Priority)
            .ThenBy(rule => rule.MaxAgeHours).ThenBy(rule => rule.Description, StringComparer.Ordinal).ToArray();
        var reports = totals.ToLookup(row => Key(row.SqlInstance, row.DatabaseName));
        // Excluded servers (dbo.BackupExcludedServers) stay visible but are exempt from rule
        // evaluation - e.g. cluster nodes where the partner runs all backups.
        var exclusions = excluded.Where(row => !string.IsNullOrWhiteSpace(row.SqlInstance))
            .Select(row => (Key: row.SqlInstance.Split('\\', 2)[0].Trim(), row.Reason))
            .Where(row => row.Key.Length > 0 && !string.IsNullOrWhiteSpace(row.Reason))
            .GroupBy(row => row.Key, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(group => group.Key, group => group.First().Reason.Trim(), StringComparer.OrdinalIgnoreCase);
        var known = inventory.ToArray();
        var instances = known.DistinctBy(db => db.SqlInstance, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(db => db.SqlInstance, StringComparer.OrdinalIgnoreCase);
        // Only databases contained in BackupReport are shown and evaluated. The inventory view
        // (v_SQLPortalDataOverview) enriches reported rows with environment and edition where possible;
        // inventory-only servers without any BackupReport row are deliberately left out.
        var databases = reports.Select(group => group.First())
            .Select(row => instances.TryGetValue(row.SqlInstance, out var instance)
                ? instance with { DatabaseName = row.DatabaseName }
                : new BackupInventory(row.SqlInstance, row.DatabaseName, null, null, null))
            .DistinctBy(db => Key(db.SqlInstance, db.DatabaseName))
            .OrderBy(db => db.SqlInstance, StringComparer.OrdinalIgnoreCase)
            .ThenBy(db => db.DatabaseName, StringComparer.OrdinalIgnoreCase);

        return databases.GroupBy(db => db.SqlInstance.Split('\\', 2)[0], StringComparer.OrdinalIgnoreCase)
            .Select(server =>
            {
                var entries = new List<BackupDatabase>();
                DateTimeOffset? collected = null;
                var excludedReason = exclusions.TryGetValue(server.Key, out var reason) ? reason : null;
                foreach (var db in server)
                {
                    var rows = reports[Key(db.SqlInstance, db.DatabaseName)];
                    var latest = rows.Max(row => row.CollectedAtUtc);
                    if (collected is null || latest > collected) collected = latest;
                    var summaries = Types.Select(type =>
                    {
                        var row = rows.FirstOrDefault(item => item.BackupType == type);
                        var rule = orderedRules.FirstOrDefault(item => item.AppliesTo(db, type));
                        var last = row?.LastSuccessUtc;
                        var violation = rule?.MaxAgeHours is int hours &&
                            (!last.HasValue || (now - last.Value).TotalHours > hours);
                        // Only servers listed in BackupExcludedServers count as exceptions.
                        // A rule with NULL MaxAgeHours simply means "no evaluation", labelled as
                        // "Keine Prüfung" in the UI instead of an exemption.
                        return new BackupTypeSummary(type, row?.Successful ?? 0, row?.Unsuccessful ?? 0,
                            last, rule?.MaxAgeHours, rule?.Description, false, violation);
                    }).ToArray();
                    if (excludedReason is not null)
                        summaries = summaries.Select(summary =>
                            summary with { IsExempt = true, IsViolation = false }).ToArray();
                    entries.Add(new BackupDatabase(db.SqlInstance, db.DatabaseName, db.Environment, summaries));
                }
                var all = entries.SelectMany(db => db.Types).ToArray();
                return new BackupServer(server.Key, all.Sum(row => row.Successful), all.Sum(row => row.Unsuccessful),
                    all.Count(row => row.IsViolation), collected, excludedReason, entries);
            }).ToArray();
    }
}
