import { useCallback, useState } from 'react';
import { portalApi } from './api';
import { formatDateTime, formatJobStatus, formatNumber } from './format';
import { useJobData } from './hooks';
import { JobServerDialog } from './JobServerDialog';
import type { JobRun, JobServerSummary } from './types';
import { EnvironmentTag, ErrorState, Icon, LoadingState, MetricCard, PageTitle, Pagination, SearchInput, StatusPill } from './ui';

const serverPageSize = 15;
const unknownEnvironment = 'Nicht klassifiziert';
const unknownServerType = 'Nicht ermittelt';

export function JobsPage({ initialFilters }: { initialFilters: URLSearchParams }) {
  const requestedStatus = initialFilters.get('status');
  const initialStatus = requestedStatus === 'not-successful' || requestedStatus === 'successful' ? requestedStatus : '';
  const initialHistory = initialFilters.get('history') === 'true';
  const [search, setSearch] = useState('');
  const [evaluation, setEvaluation] = useState(
    initialStatus === 'not-successful' && initialHistory ? 'history' : initialStatus,
  );
  const [environment, setEnvironment] = useState('');
  const [serverType, setServerType] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [historyDays, setHistoryDays] = useState(7);
  const [selectedServer, setSelectedServer] = useState<string | null>(null);
  const rulesRequired = evaluation === 'rules' || evaluation === 'missing';
  const fetchServers = useCallback(
    (signal: AbortSignal) => portalApi.jobServers(historyDays, true, signal),
    [historyDays],
  );
  const servers = useJobData(fetchServers, revision);
  const violations = useJobData(fetchAllViolations, revision);
  const refresh = () => setRevision((value) => value + 1);

  const allServers = servers.data ?? [];
  const violationCounts = new Map<string, number>();
  const missingRuns = new Set<string>();
  if (!violations.failed && !violations.loading) {
    for (const { serverName, isMissingRun } of violations.data ?? []) {
      violationCounts.set(serverName, (violationCounts.get(serverName) ?? 0) + 1);
      if (isMissingRun) missingRuns.add(serverName);
    }
  }
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const candidateServers = allServers.filter((server) =>
    server.totalJobs > 0 || violationCounts.has(server.serverName));
  const environments = [...new Set([environment, ...candidateServers.map((server) => server.environment ?? unknownEnvironment)])]
    .filter(Boolean).sort();
  const serverTypes = [...new Set([serverType, ...candidateServers.map((server) => server.serverType ?? unknownServerType)])]
    .filter(Boolean).sort();
  const scopedServers = candidateServers.filter((server) =>
    server.serverName.toLocaleLowerCase().includes(normalizedSearch)
    && (!environment || (server.environment ?? unknownEnvironment) === environment)
    && (!serverType || (server.serverType ?? unknownServerType) === serverType));
  const metrics = [
    { status: 'not-successful', label: 'Nicht alle Jobs erfolgreich', icon: 'alert', tone: 'red',
      matches: (server: JobServerSummary) => server.successfulJobs < server.totalJobs },
    { status: 'successful', label: 'Alle Jobs erfolgreich', icon: 'check', tone: 'green',
      matches: (server: JobServerSummary) => server.totalJobs > 0 && server.successfulJobs === server.totalJobs },
    { status: 'rules', label: 'Regelabweichungen', icon: 'settings', tone: 'amber',
      matches: (server: JobServerSummary) => violationCounts.has(server.serverName) },
    { status: 'missing', label: 'Ausgebliebene Läufe', icon: 'clock', tone: 'red',
      matches: (server: JobServerSummary) => missingRuns.has(server.serverName) },
  ] as const;
  const selectedMetric = metrics.find((metric) => metric.status === evaluation);
  const filtered = scopedServers.filter((server) => evaluation === 'history'
    ? server.hasUnsuccessfulHistory
    : !selectedMetric || selectedMetric.matches(server)
  ).sort((left, right) => left.serverName.localeCompare(right.serverName));
  const totalPages = Math.max(1, Math.ceil(filtered.length / serverPageSize));
  const currentPage = Math.min(page, totalPages);
  const serverOffset = (currentPage - 1) * serverPageSize;
  const loading = servers.loading || (rulesRequired && violations.loading);
  const failed = servers.failed || (rulesRequired && violations.failed);

  return (
    <>
      <PageTitle
        eyebrow="SQL Server Agent"
        title="Jobs"
        description="Jobs und Regelabweichungen pro Server."
        action={<button className="button button--secondary" onClick={refresh} disabled={loading}><Icon name="refresh" size={17} />Aktualisieren</button>}
      />
      <section className="metric-grid jobs-metrics" aria-label="Jobstatus nach Servern">
        {metrics.map(({ status, label, icon, tone, matches }) => {
          const usesRules = status === 'rules' || status === 'missing';
          const unavailable = servers.loading || servers.failed || (usesRules && (violations.loading || violations.failed));
          const count = scopedServers.filter(matches).length;
          return (
            <MetricCard key={status} label={label} value={unavailable ? '–' : formatNumber(count)}
              detail={usesRules ? 'Server im Prüfzeitfenster' : 'Server · letzter Lauf je Job'}
              icon={icon} tone={unavailable ? 'blue' : count === 0 && status !== 'successful' ? 'green' : tone}
              active={evaluation === status}
              onClick={() => { setEvaluation(evaluation === status ? '' : status); setPage(1); }} />
          );
        })}
      </section>
      <section className="panel jobs-panel" aria-labelledby="job-server-summaries">
        <header className="panel__header">
          <div><h2 id="job-server-summaries">Jobstatus pro Server</h2><p>Die Erfolgsquote basiert auf dem letzten abgeschlossenen Lauf je Job und SQL-Instanz im gewählten Zeitraum. Für Regeln gilt das jeweilige Prüfzeitfenster.</p></div>
          {!loading && !failed && <span className="summary-count jobs-count">{formatNumber(filtered.length)}{filtered.length !== candidateServers.length && ` von ${formatNumber(candidateServers.length)}`} Server</span>}
        </header>
        <div className="filter-bar jobs-filter-bar">
          <SearchInput value={search} placeholder="Server suchen …" onChange={(value) => { setSearch(value); setPage(1); }} />
          <label className="select-field">
            <span>Historienzeitraum</span>
            <select value={historyDays} onChange={(event) => { setHistoryDays(Number(event.target.value)); setPage(1); }}>
              <option value={1}>Letzte 24 Stunden</option>
              <option value={3}>Letzte 3 Tage</option>
              <option value={7}>Letzte 7 Tage</option>
              <option value={30}>Letzte 30 Tage</option>
              <option value={90}>Letzte 90 Tage</option>
            </select>
          </label>
          <label className="select-field">
            <span id="jobs-server-status-label">Serverstatus</span>
            <select aria-labelledby="jobs-server-status-label" value={evaluation} onChange={(event) => { setEvaluation(event.target.value); setPage(1); }}>
              <option value="">Alle Server</option>
              <option value="successful">Alle letzten Läufe erfolgreich</option>
              <option value="not-successful">Letzter Lauf nicht erfolgreich</option>
              <option value="rules">Mit Regelabweichungen</option>
              <option value="missing">Mit ausgebliebenen Läufen</option>
              <option value="history">Nicht erfolgreiche Läufe in der Historie</option>
            </select>
          </label>
          <label className="select-field">
            <span id="jobs-environment-label">Umgebung</span>
            <select aria-labelledby="jobs-environment-label" value={environment} onChange={(event) => { setEnvironment(event.target.value); setPage(1); }}>
              <option value="">Alle Umgebungen</option>
              {environments.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label className="select-field">
            <span id="jobs-server-type-label">Servertyp</span>
            <select aria-labelledby="jobs-server-type-label" value={serverType} onChange={(event) => { setServerType(event.target.value); setPage(1); }}>
              <option value="">Alle Servertypen</option>
              {serverTypes.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
        </div>
        {!loading && !failed && violations.loading && <div className="jobs-empty" role="status">Regelabweichungen werden geladen …</div>}
        {!loading && !failed && violations.failed && (
          <div className="jobs-rule-error" role="alert">
            <span>Regelabweichungen konnten nicht geladen werden.</span>
            <button className="text-button" onClick={refresh}>Erneut versuchen</button>
          </div>
        )}
        {loading ? <LoadingState label="Jobstatus der Server wird geladen" /> :
          failed ? <ErrorState retry={refresh} /> :
          filtered.length > 0 ? (
            <>
              <div className="jobs-server-list">
                {filtered.slice(serverOffset, serverOffset + serverPageSize).map((server) => (
                  <JobServerRow key={server.serverName} server={server} violationCount={violationCounts.get(server.serverName) ?? 0}
                    onOpen={() => setSelectedServer(server.serverName)} />
                ))}
              </div>
              {totalPages > 1 && <Pagination page={currentPage} totalPages={totalPages} totalItems={filtered.length} onChange={setPage} />}
            </>
          ) : <div className="jobs-empty" role="status">Keine passenden Server gefunden.</div>}
      </section>
      {selectedServer && (
        <JobServerDialog
          serverName={selectedServer}
          onClose={() => setSelectedServer(null)}
        />
      )}
    </>
  );
}

function fetchAllViolations(signal: AbortSignal) {
  return portalApi.jobViolations(undefined, signal);
}

function JobServerRow({ server, violationCount, onOpen }: { server: JobServerSummary; violationCount: number; onOpen: () => void }) {
  const { serverName, successfulJobs, totalJobs, environment, serverType, lastScanAtUtc } = server;
  const unsuccessfulJobs = totalJobs - successfulJobs;
  const percent = totalJobs > 0 ? successfulJobs * 100 / totalJobs : 0;

  return (
    <button type="button" className="server-compliance-row server-compliance-row--expanded jobs-server-row" aria-haspopup="dialog" onClick={onOpen}>
      <div>
        <div className="jobs-server-name">
          <strong>{serverName}</strong>
          <EnvironmentTag value={environment ?? unknownEnvironment} />
          <small>{serverType ?? 'Servertyp nicht ermittelt'}</small>
        </div>
        <span>
          {formatNumber(totalJobs)} {totalJobs === 1 ? 'Job' : 'Jobs'} · Letzter Scan{' '}
          {lastScanAtUtc ? <time dateTime={lastScanAtUtc}>{formatDateTime(lastScanAtUtc)}</time> : 'nicht verfügbar'}
        </span>
      </div>
      {totalJobs > 0 ? (
        <div className="server-compliance-score">
          <span>Erfolgsquote <b>{formatNumber(percent, 1)} %</b></span>
          <progress className="jobs-success-bar" max={100} value={percent} aria-label={`Erfolgsquote für ${serverName}`} />
        </div>
      ) : <div className="server-compliance-counts">Keine Läufe im Zeitraum</div>}
      <div className="server-compliance-counts">
        {totalJobs > 0 && (
          <>
            <span>{formatNumber(successfulJobs)} erfolgreich</span>
            <span className={unsuccessfulJobs ? 'server-compliance-counts--danger' : ''}>{formatNumber(unsuccessfulJobs)} nicht erfolgreich</span>
          </>
        )}
        {violationCount > 0 && (
          <StatusPill tone="danger" status={`${formatNumber(violationCount)} ${violationCount === 1 ? 'Regelabweichung' : 'Regelabweichungen'}`} />
        )}
      </div>
      <Icon name="chevron-right" size={17} />
    </button>
  );
}

export function DashboardJobRuns({ revision, onOpen }: { revision: number; onOpen: () => void }) {
  const [retry, setRetry] = useState(0);
  const result = useJobData(fetchDashboardJobRuns, revision + retry);

  return (
    <section className="panel jobs-panel" aria-labelledby="dashboard-job-runs">
      <header className="panel__header">
        <div><h2 id="dashboard-job-runs">Nicht erfolgreiche Jobläufe</h2><p>Die jüngsten fehlgeschlagenen oder abgebrochenen Läufe aus der Jobhistorie</p></div>
        <button className="text-button" onClick={onOpen}>Alle anzeigen</button>
      </header>
      {result.loading ? <LoadingState label="Jobläufe werden geladen" /> :
        result.failed ? <ErrorState retry={() => setRetry((value) => value + 1)} /> :
        result.data?.items.length ? <DashboardJobRunsTable runs={result.data.items} /> :
        <div className="jobs-empty" role="status">Keine fehlgeschlagenen oder abgebrochenen Läufe erfasst</div>}
    </section>
  );
}

function fetchDashboardJobRuns(signal: AbortSignal) {
  return portalApi.jobRuns({ status: 'not-successful', history: true, pageSize: 5 }, signal);
}

function DashboardJobRunsTable({ runs }: { runs: JobRun[] }) {
  return (
    <div className="table-scroll">
      <table className="jobs-table">
        <thead><tr><th>Job</th><th>Server / SQL-Instanz</th><th>Start</th><th>Dauer</th><th>Status</th><th>Agent-Meldung</th></tr></thead>
        <tbody>
          {runs.map((run, index) => (
            <tr key={`${run.serverName}-${run.sqlInstance}-${run.jobName}-${run.startedAt}-${index}`}>
              <td><strong>{run.jobName}</strong></td>
              <td><strong>{run.serverName}</strong>{run.sqlInstance !== run.serverName && <small>{run.sqlInstance}</small>}</td>
              <td>{run.startedAt ? formatDateTime(run.startedAt) : '–'}</td>
              <td>{run.duration ?? '–'}</td>
              <td><StatusPill status={formatJobStatus(run.status)} /></td>
              <td>{run.message ? <details className="jobs-message"><summary>Meldung anzeigen</summary><p>{run.message}</p></details> : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
