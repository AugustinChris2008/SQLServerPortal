import { useCallback, useRef, useState } from 'react';
import { portalApi } from './api';
import type { BackupDatabase, BackupRun, BackupType } from './backupTypes';
import { formatBerlinDateTime, formatNumber } from './format';
import { useJobData as usePortalData, useModalDialog } from './hooks';
import { ErrorState, Icon, LoadingState, Pagination, StatusPill } from './ui';

export function BackupHistoryDialog({ database, close }: { database: BackupDatabase; close: () => void }) {
  const dialog = useModalDialog();
  const body = useRef<HTMLDivElement>(null);
  const [type, setType] = useState<BackupType | ''>('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const fetchHistory = useCallback((signal: AbortSignal) =>
    portalApi.backupHistory(database.sqlInstance, database.databaseName, type, page, signal), [database, type, page]);
  const { data, loading, failed } = usePortalData(fetchHistory, revision);

  return (
    <dialog ref={dialog} className="server-detail-modal jobs-dialog jobs-history-dialog backup-dialog" aria-labelledby="backup-history-title"
      onCancel={event => { event.preventDefault(); event.stopPropagation(); close(); }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <header className="server-detail-modal__header">
        <div><span className="eyebrow">Backuphistorie</span>
          <h2 id="backup-history-title">{database.databaseName}</h2>
          <p>{database.sqlInstance} · Gesamte Historie · Berliner Zeit</p></div>
        <button className="icon-button" aria-label="Backuphistorie schließen" onClick={close}><Icon name="close" /></button>
      </header>
      <div ref={body} className="server-detail-modal__body">
        <div className="backup-switch" role="group" aria-label="Backuptyp">
          {(['', 'LOG', 'DIFF', 'FULL'] as const).map(value =>
            <button key={value} aria-pressed={type === value} onClick={() => { setType(value); setPage(1); }}>
              {value || 'Alle'}
            </button>)}
        </div>
        {loading ? <LoadingState label="Backuphistorie wird geladen" /> :
          failed ? <ErrorState retry={() => setRevision(value => value + 1)} /> :
          !data?.items.length ? <div className="jobs-empty" role="status">Keine Backups erfasst.</div> :
          <section className="restore-history">
            <header><h3>{type || 'Alle Typen'}</h3><strong>{formatNumber(data.totalItems)} {data.totalItems === 1 ? 'Backup' : 'Backups'}</strong></header>
            <div className="restore-history-list">
              {data.items.map((run, index) => <HistoryEntry key={`${type}-${page}-${index}`} run={run} />)}
            </div>
            {data.totalPages > 1 && <Pagination page={page} totalPages={data.totalPages} totalItems={data.totalItems}
              onChange={value => { setPage(value); body.current?.scrollTo(0, 0); }} />}
          </section>}
      </div>
    </dialog>
  );
}

function HistoryEntry({ run }: { run: BackupRun }) {
  const tone = run.status === 'SUCCESS' ? 'success' : run.status ? 'danger' : 'neutral';
  const label = run.status === 'SUCCESS' ? 'Erfolgreich' : run.status === 'FAILED' ? 'Fehlgeschlagen' : run.status ?? 'Unbekannt';
  return (
    <article className={`restore-history-entry restore-history-entry--${tone}`}>
      <span className="restore-history-entry__marker" aria-hidden="true" />
      <div className="restore-history-entry__content backup-entry">
        <header>
          <strong>{run.backupType} {run.copyOnly && '· Copy-only'} · {formatBerlinDateTime(run.startTimeUtc)}</strong>
          <StatusPill status={label} tone={tone} />
        </header>
        <p>Ende {formatBerlinDateTime(run.endTimeUtc)}
          {run.durationSec !== null && ` · Dauer ${formatNumber(run.durationSec, 3)} s`}
          {run.sizeMB !== null && ` · ${formatNumber(run.sizeMB, 2)} MB`}
          {run.compressedSizeMB !== null && ` · Komprimiert ${formatNumber(run.compressedSizeMB, 2)} MB`}</p>
        {(run.errorMessage || run.errorNumber !== null) && <div className="jobs-agent-message">
          <strong>Fehler {run.errorNumber}</strong>{run.errorMessage && <p>{run.errorMessage}</p>}
        </div>}
        <details>
          <summary>Quelle und Sicherungspfad</summary>
          <p>{run.source ?? 'Unbekannte Quelle'}{run.sourceId !== null && ` · ID ${run.sourceId}`}
            {run.jobName && ` · Job ${run.jobName}`} · Erfasst {formatBerlinDateTime(run.collectedAtUtc)}</p>
          <code>{run.backupPath || 'Kein Pfad erfasst'}</code>
        </details>
      </div>
    </article>
  );
}
