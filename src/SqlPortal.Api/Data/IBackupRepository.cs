using SqlPortal.Api.Models;

namespace SqlPortal.Api.Data;

public interface IBackupRepository
{
    Task<IReadOnlyList<BackupServer>> GetServersAsync(int? historyDays, CancellationToken cancellationToken);
    Task<PagedResult<BackupRun>> GetHistoryAsync(BackupHistoryQuery query, CancellationToken cancellationToken);
}
