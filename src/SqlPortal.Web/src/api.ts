import type { BackupRun, BackupServer, BackupType } from './backupTypes';
import type {
  AnalyticsOverview,
  ConfigurationCheck,
  ConfigurationOverview,
  DatabaseDetail,
  JobMonitoringResult,
  JobRun,
  JobRunQuery,
  JobServerSummary,
  ListQuery,
  PagedResult,
  PortalDatabase,
  PortalOverview,
  PortalServer,
  RestoreTestDatabase,
  RestoreTestHistoryDetail,
  RestoreTestOverview,
  ServerDetail,
  ServerFilterOptions,
} from './types';

function toQueryString(query: ListQuery | JobRunQuery | Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  });
  const value = search.toString();
  return value ? `?${value}` : '';
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    signal,
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }

  return (await response.json()) as T;
}

export const portalApi = {
  backupServers: (historyDays: number | undefined, signal: AbortSignal) =>
    getJson<BackupServer[]>(`/api/v1/backups/servers${toQueryString({ historyDays })}`, signal),
  backupHistory: (sqlInstance: string, databaseName: string, backupType: BackupType | '', page: number, signal: AbortSignal) =>
    getJson<PagedResult<BackupRun>>(`/api/v1/backups/history${toQueryString({ sqlInstance, databaseName, backupType, page })}`, signal),
  jobServers: (historyDays: number, includeInactive: boolean, signal?: AbortSignal) =>
    getJson<JobServerSummary[]>(`/api/v1/jobs/servers${toQueryString({ historyDays, includeInactive: includeInactive || undefined })}`, signal),
  jobRuns: (query: JobRunQuery, signal?: AbortSignal) =>
    getJson<PagedResult<JobRun>>(`/api/v1/jobs/runs${toQueryString(query)}`, signal),
  jobMonitoring: (server: string, signal?: AbortSignal) =>
    getJson<JobMonitoringResult[]>(`/api/v1/jobs/monitoring${toQueryString({ server })}`, signal),
  jobViolations: (server?: string, signal?: AbortSignal) =>
    getJson<JobMonitoringResult[]>(`/api/v1/jobs/violations${toQueryString({ server })}`, signal),
  overview: (signal?: AbortSignal) =>
    getJson<PortalOverview>('/api/v1/overview', signal),
  analyticsOverview: (signal?: AbortSignal) =>
    getJson<AnalyticsOverview>('/api/v1/analytics/overview', signal),
  servers: (query: ListQuery, signal?: AbortSignal) =>
    getJson<PagedResult<PortalServer>>(`/api/v1/servers${toQueryString(query)}`, signal),
  serverFilters: (signal?: AbortSignal) =>
    getJson<ServerFilterOptions>('/api/v1/servers/filters', signal),
  serverDetail: (serverId: number, signal?: AbortSignal) =>
    getJson<ServerDetail>(`/api/v1/servers/${serverId}`, signal),
  databases: (query: ListQuery, signal?: AbortSignal) =>
    getJson<PagedResult<PortalDatabase>>(`/api/v1/databases${toQueryString(query)}`, signal),
  databaseDetail: (databaseId: number, signal?: AbortSignal) =>
    getJson<DatabaseDetail>(`/api/v1/databases/${databaseId}`, signal),
  configurationOverview: (signal?: AbortSignal) =>
    getJson<ConfigurationOverview>('/api/v1/configuration/overview', signal),
  configurationChecks: (query: ListQuery, signal?: AbortSignal) =>
    getJson<PagedResult<ConfigurationCheck>>(`/api/v1/configuration/checks${toQueryString(query)}`, signal),
  restoreTestOverview: (period: string, signal?: AbortSignal) =>
    getJson<RestoreTestOverview>(`/api/v1/restore-tests/overview?period=${encodeURIComponent(period)}`, signal),
  restoreTestDatabases: (query: ListQuery, signal?: AbortSignal) =>
    getJson<PagedResult<RestoreTestDatabase>>(`/api/v1/restore-tests/databases${toQueryString(query)}`, signal),
  restoreTestHistory: (databaseId: number, period: string, signal?: AbortSignal) =>
    getJson<RestoreTestHistoryDetail>(`/api/v1/restore-tests/databases/${databaseId}/history?period=${encodeURIComponent(period)}`, signal),
};

