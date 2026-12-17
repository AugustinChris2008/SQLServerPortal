import { useCallback, useState } from 'react';
import { portalApi } from './api';
import { BackupHistoryDialog } from './BackupHistoryDialog';
import type { BackupDatabase, BackupServer, BackupTypeSummary } from './backupTypes';
import { formatBerlinDateTime, formatNumber, formatOverdueShort, formatRelativeShort } from './format';
import { useJobData as usePortalData, useModalDialog } from './hooks';
import { EnvironmentTag, ErrorState, Icon, LoadingState, MetricCard, PageTitle, Pagination, SearchInput, StatusPill } from './ui';
import './backups.css';

const periods = [
  [1, 'Letzte 24 Stunden'], [3, 'Letzte 3 Tage'], [7, 'Letzte 7 Tage'],
  [30, 'Letzte 30 Tage'], [90, 'Letzte 90 Tage'], [0, 'Gesamte Historie'],
] as const;

const databasePageSize = 20;

const serverStatuses = [
  { key: 'clean', label: 'Server erfolgreich', icon: 'check', tone: 'green' },
  { key: 'failed', label: 'Server nicht erfolgreich', icon: 'alert', tone: 'red' },
  { key: 'violated', label: 'Server mit Regelabweichung', icon: 'clock', tone: 'amber' },
  { key: 'idle', label: 'Server ohne Sicherung', icon: 'backup', tone: 'violet' },
] as const;

type ServerStatus = (typeof serverStatuses)[number]['key'];

const statusDetails: Record<ServerStatus, string> = {
  clean: 'Ohne Fehler und Abweichung',
  failed: 'Min. 1 Fehler im Zeitraum',
  violated: 'Regeln über gesamte Historie',
  idle: 'Kein Ergebnis im Zeitraum',
};

const hasServerStatus: Record<ServerStatus, (server: BackupServer) => boolean> = {
  clean: server => !!server.exclusionReason
    || (server.successful > 0 && server.unsuccessful === 0 && server.violations === 0),
  failed: server => !server.exclusionReason && server.unsuccessful > 0,
  violated: server => server.violations > 0,
  idle: server => !server.exclusionReason
    && server.successful + server.unsuccessful === 0 && server.violations === 0,
};

export function BackupsPage() {
  const [days, setDays] = useState(7);
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ServerStatus | ''>('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<BackupServer | null>(null);
  const fetchServers = useCallback((signal: AbortSignal) => portalApi.backupServers(days || undefined, signal), [days]);
  const { data, loading, failed } = usePortalData(fetchServers, revision);
  const refresh = () => setRevision(value => value + 1);
  const period = periods.find(([value]) => value === days)![1];
  const query = search.trim().toLowerCase();
  const servers = (data ?? []).filter(server => server.serverName.toLowerCase().includes(query)
    || server.databases.some(db => db.sqlInstance.toLowerCase().includes(query)));
  const visible = servers.filter(server => !filter || hasServerStatus[filter](server));
  const totalPages = Math.max(1, Math.ceil(visible.length / 15));
  const currentPage = Math.min(page, totalPages);

  return (
    <>
      <PageTitle eyebrow="Datensicherung" title="Backups"
        description="Sicherungen und Regelabweichungen pro Server. Alle Zeiten in Berliner Ortszeit."
        action={<button className="button button--secondary" onClick={refresh} disabled={loading}><Icon name="refresh" size={17} />Aktualisieren</button>} />
      <section className="metric-grid jobs-metrics backup-metrics" aria-label="Serverübersicht">
        <MetricCard icon="server" tone="blue" label="SQL Server" detail="Alle Server der Suche"
          value={loading || failed ? '–' : formatNumber(servers.length)} active={!filter} onClick={() => { setFilter(''); setPage(1); }} />
        {serverStatuses.map(({ key, label, icon, tone }) => (
          <MetricCard key={key} icon={icon} tone={tone} label={label}
            value={loading || failed ? '–' : formatNumber(servers.filter(hasServerStatus[key]).length)}
            detail={statusDetails[key]}
            active={filter === key} onClick={() => { setFilter(filter === key ? '' : key); setPage(1); }} />
        ))}
      </section>
      <section className="panel jobs-panel" aria-labelledby="backup-servers">
        <header className="panel__header">
          <div><h2 id="backup-servers">Backups pro Server</h2>
            <p>Der Zeitraum gilt für die Anzahl der Backups. Für jede Regel zählt die letzte erfolgreiche Sicherung der gesamten Historie.</p>
          </div>
          {!failed && !loading && <span className="summary-count jobs-count">{formatNumber(visible.length)} Server</span>}
        </header>
        <div className="filter-bar jobs-filter-bar">
          <SearchInput placeholder="Server oder Instanz suchen …" value={search} onChange={value => { setSearch(value); setPage(1); }} />
          <label className="select-field"><span>Zeitraum</span>
            <select value={days} onChange={event => { setDays(Number(event.target.value)); setPage(1); }}>
              {periods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        {loading ? <LoadingState label="Backupübersicht wird geladen" /> : failed ? <ErrorState retry={refresh} /> :
          !visible.length ? <div className="jobs-empty" role="status">Keine passenden Server gefunden.</div> :
          <>
            <div className="jobs-server-list">
              {visible.slice((currentPage - 1) * 15, currentPage * 15).map(server =>
                <ServerRow key={server.serverName} server={server} open={() => setSelected(server)} />)}
            </div>
            {totalPages > 1 && <Pagination page={currentPage} totalPages={totalPages} totalItems={visible.length} onChange={setPage} />}
          </>}
      </section>
      {selected && <ServerDialog server={selected} period={period} close={() => setSelected(null)} />}
    </>
  );
}

function ServerRow({ server, open }: { server: BackupServer; open: () => void }) {
  const { serverName, successful, unsuccessful, violations, databases, collectedAtUtc, exclusionReason } = server;
  const total = successful + unsuccessful;
  const environments = new Set(databases.map(db => db.environment).filter(Boolean));
  return (
    <button className="server-compliance-row server-compliance-row--expanded jobs-server-row" aria-haspopup="dialog" onClick={open}>
      <div>
        <div className="jobs-server-name">
          <strong>{serverName}</strong>
          {Array.from(environments, env => env && <EnvironmentTag key={env} value={env} />)}
          <small>{formatNumber(databases.length)} {databases.length === 1 ? 'Datenbank' : 'Datenbanken'}</small>
        </div>
        <span>{collectedAtUtc ? `Zuletzt erfasst ${formatBerlinDateTime(collectedAtUtc)}` : 'Keine Backupdaten erfasst'}</span>
      </div>
      {exclusionReason ? <div className="server-compliance-score">
        <span className="backup-score-head">
          <span>Erfolgsquote <b>100 %</b></span>
          <StatusPill tone="neutral" status={exclusionReason} />
        </span>
        <progress className="jobs-success-bar" max={1} value={1} aria-label={`Erfolgsquote für ${serverName}`} />
      </div> : total ? <div className="server-compliance-score">
        <span className="backup-score-head">
          <span>Erfolgsquote <b>{formatNumber(successful / total * 100, 1)} %</b></span>
          <StatusPill tone={violations ? 'danger' : 'neutral'}
            status={`${formatNumber(violations)} ${violations === 1 ? 'Regelabweichung' : 'Regelabweichungen'}`} />
        </span>
        <progress className="jobs-success-bar" max={total} value={successful} aria-label={`Erfolgsquote für ${serverName}`} />
      </div> : <div className="backup-row-score">
        <span className="server-compliance-counts">Keine Ergebnisse im Zeitraum</span>
        <StatusPill tone={violations ? 'danger' : 'neutral'}
          status={`${formatNumber(violations)} ${violations === 1 ? 'Regelabweichung' : 'Regelabweichungen'}`} />
      </div>}
      <div className="server-compliance-counts">
        {exclusionReason
          ? <span>{exclusionReason}: Backups laufen auf dem Clusterpartner, keine eigenen Sicherungen</span>
          : <>
            <span>{formatNumber(successful)} erfolgreich</span>
            <span className={unsuccessful ? 'server-compliance-counts--danger' : ''}>{formatNumber(unsuccessful)} nicht erfolgreich</span>
          </>}
      </div>
      <Icon name="chevron-right" size={17} />
    </button>
  );
}

function ServerDialog({ server, period, close }: { server: BackupServer; period: string; close: () => void }) {
  const dialog = useModalDialog();
  const [database, setDatabase] = useState<BackupDatabase | null>(null);
  const [search, setSearch] = useState('');
  const [onlyViolations, setOnlyViolations] = useState(false);
  const [page, setPage] = useState(1);
  const query = search.trim().toLowerCase();
  const matches = server.databases.filter(db =>
    (db.databaseName.toLowerCase().includes(query) || db.sqlInstance.toLowerCase().includes(query))
    && (!onlyViolations || db.types.some(type => type.isViolation)));
  const totalPages = Math.ceil(matches.length / databasePageSize);
  return (
    <dialog ref={dialog} className="server-detail-modal jobs-dialog backup-dialog" aria-labelledby="backup-server-title"
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <header className="server-detail-modal__header">
        <div><span className="eyebrow">Datenbanksicherungen</span><h2 id="backup-server-title">{server.serverName}</h2>
          <p>{period} · Letzter Erfolg aus der gesamten Historie in Berliner Zeit</p>
          {server.exclusionReason && <p className="backup-dialog-exclusion">
            <strong>{server.exclusionReason}</strong> · Backups werden über den Clusterpartner ausgeführt.
            Regelbewertung ausgenommen, Erfolgsquote 100 %.</p>}</div>
        <button className="icon-button" aria-label="Datenbankübersicht schließen" onClick={close}><Icon name="close" /></button>
      </header>
      <div className="server-detail-modal__body">
        <div className="filter-bar jobs-filter-bar jobs-dialog-filters">
          <SearchInput placeholder="Datenbank oder Instanz suchen …" value={search} onChange={value => { setSearch(value); setPage(1); }} />
          <label className="backup-check"><input type="checkbox" checked={onlyViolations}
            onChange={event => { setOnlyViolations(event.target.checked); setPage(1); }} />Nur mit Regelabweichung</label>
        </div>
        {!matches.length && <div role="status" className="jobs-empty">Keine passenden Datenbanken gefunden.</div>}
        {!!matches.length && (
          <p className="backup-db-summary">
            <span><strong>{formatNumber(matches.length)}</strong> {matches.length === 1 ? 'Datenbank' : 'Datenbanken'}</span>
            <span><strong>{formatNumber(matches.filter(db => db.types.some(type => type.isViolation)).length)}</strong> mit Regelabweichung</span>
          </p>
        )}
        <div className="backup-db-cards">
          {matches.slice((page - 1) * databasePageSize, page * databasePageSize).map(db => (
            <article key={JSON.stringify([db.sqlInstance, db.databaseName])} className="backup-db-card">
              <header className="backup-db-card__head">
                <span className={`backup-db-card__dot backup-db-card__dot--${db.types.some(type => type.isViolation) ? 'danger' : 'ok'}`} aria-hidden="true" />
                <button className="backup-db-card__link" aria-haspopup="dialog" onClick={() => setDatabase(db)}>
                  {db.databaseName}
                </button>
                {db.environment && <EnvironmentTag value={db.environment} />}
                <div className="backup-chip-row">{db.types.map(type => <TypeChip key={type.backupType} type={type} />)}</div>
              </header>
              <p className="backup-db-card__instance" title={db.sqlInstance}>{db.sqlInstance}</p>
            </article>
          ))}
        </div>
        {totalPages > 1 && <Pagination page={page} totalPages={totalPages} totalItems={matches.length}
          onChange={value => { setPage(value); dialog.current?.querySelector('.server-detail-modal__body')?.scrollTo(0, 0); }} />}
      </div>
      {database && <BackupHistoryDialog database={database} close={() => setDatabase(null)} />}
    </dialog>
  );
}

function TypeChip({ type }: { type: BackupTypeSummary }) {
  const { backupType, successful, unsuccessful, lastSuccessUtc, isViolation, isExempt, maxAgeHours, ruleDescription } = type;
  const details = [
    `${formatNumber(successful)} erfolgreich, ${formatNumber(unsuccessful)} nicht erfolgreich`,
    lastSuccessUtc ? `Letzter Erfolg ${formatBerlinDateTime(lastSuccessUtc)}` : 'Kein Erfolg erfasst',
    isExempt ? 'Server-Ausnahme (BackupExcludedServers)'
      : maxAgeHours === null ? 'Keine prüfende Regel' : `Max. ${maxAgeHours} h`,
    ruleDescription,
  ].filter(Boolean).join(' · ');
  let text: string;
  if (isViolation) text = lastSuccessUtc ? `${formatOverdueShort(lastSuccessUtc)} überfällig` : 'Fehlt';
  else if (lastSuccessUtc) text = formatRelativeShort(lastSuccessUtc);
  else text = isExempt ? 'Ausnahme' : 'Keine Prüfung';
  if (unsuccessful > 0) text += ` · ${formatNumber(unsuccessful)} ✗`;
  const state = isViolation ? 'danger' : lastSuccessUtc ? 'ok' : 'muted';
  return (
    <span className={`backup-chip backup-chip--${state}`} title={details}>
      <strong>{backupType}</strong>
      <small>{text}</small>
    </span>
  );
}
