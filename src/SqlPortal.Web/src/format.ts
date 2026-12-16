import type { JobRun } from './types';

const jobStatusLabels: Record<JobRun['status'], string> = {
  Succeeded: 'Erfolgreich',
  Failed: 'Fehlgeschlagen',
  Canceled: 'Abgebrochen',
};

export function formatJobStatus(status: JobRun['status']): string {
  return jobStatusLabels[status];
}

export function formatNumber(value: number, maximumFractionDigits = 0): string {
  return new Intl.NumberFormat('de-DE', { maximumFractionDigits }).format(value);
}

export function formatStorage(gigabytes: number): string {
  const formatValue = (value: number) => new Intl.NumberFormat('de-DE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);

  if (gigabytes >= 1024) {
    return `${formatValue(gigabytes / 1024)} TB`;
  }
  if (gigabytes >= 1) {
    return `${formatValue(gigabytes)} GB`;
  }
  return `${formatValue(gigabytes * 1024)} MB`;
}

export function formatPercent(value: number | null): string {
  return value === null ? '–' : `${formatNumber(value, 0)} %`;
}

const berlinDateTime = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'long',
});

export function formatBerlinDateTime(value: string | null): string {
  return value ? berlinDateTime.format(new Date(value)) : '–';
}

const berlinDateTimeShort = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: '2-digit',
  hour: '2-digit', minute: '2-digit',
});

/** Kurzform für enge Listen, z. B. "15.12.26, 03:00". */
export function formatBerlinDateTimeShort(value: string | null): string {
  return value ? berlinDateTimeShort.format(new Date(value)) : '–';
}

export function formatDateTime(value: string | null): string {
  if (!value) return 'Nicht verfügbar';
  return new Intl.DateTimeFormat('de-DE', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

export function formatDate(value: string | null): string {
  if (!value) return 'Nicht hinterlegt';
  return new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' }).format(new Date(value));
}

export function relativeTime(value: string | null): string {
  if (!value) return 'unbekannt';
  const differenceMinutes = Math.round((new Date(value).getTime() - Date.now()) / 60_000);
  const formatter = new Intl.RelativeTimeFormat('de-DE', { numeric: 'auto' });

  if (Math.abs(differenceMinutes) < 60) {
    return formatter.format(differenceMinutes, 'minute');
  }

  const hours = Math.round(differenceMinutes / 60);
  if (Math.abs(hours) < 24) {
    return formatter.format(hours, 'hour');
  }

  return formatter.format(Math.round(hours / 24), 'day');
}

export function statusTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' {
  const normalized = status.toLowerCase();
  if (normalized === 'gesund' || normalized === 'konform' || normalized === 'erfolgreich') return 'success';
  if (normalized === 'warnung' || normalized === 'übersprungen' || normalized === 'abgebrochen') return 'warning';
  if (normalized === 'kritisch' || normalized === 'abweichung' || normalized === 'fehlgeschlagen') return 'danger';
  return 'neutral';
}

