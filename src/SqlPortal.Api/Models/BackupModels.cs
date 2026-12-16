namespace SqlPortal.Api.Models;

public sealed record BackupServer(
    string ServerName, int Successful, int Unsuccessful, int Violations,
    DateTimeOffset? CollectedAtUtc, string? ExclusionReason, IReadOnlyList<BackupDatabase> Databases);

public sealed record BackupDatabase(
    string SqlInstance, string DatabaseName, string? Environment,
    IReadOnlyList<BackupTypeSummary> Types);

public sealed record BackupTypeSummary(
    string BackupType, int Successful, int Unsuccessful, DateTimeOffset? LastSuccessUtc,
    int? MaxAgeHours, string? RuleDescription, bool IsExempt, bool IsViolation);

public sealed record BackupRun(
    string BackupType, string? Status, DateTimeOffset? StartTimeUtc, DateTimeOffset? EndTimeUtc,
    DateTimeOffset? CollectedAtUtc, decimal? DurationSec, decimal? SizeMB, decimal? CompressedSizeMB,
    bool? CopyOnly, string? BackupPath, int? ErrorNumber, string? ErrorMessage,
    string? JobName, string? Source, long? SourceId);

public sealed record BackupHistoryQuery(string SqlInstance, string DatabaseName, string? BackupType, int Page)
{
    public const int PageSize = 20;
    public int Offset => (Page - 1) * PageSize;
}
