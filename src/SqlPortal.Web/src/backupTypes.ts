export type BackupType = 'LOG' | 'DIFF' | 'FULL';

export interface BackupServer {
  serverName: string;
  successful: number;
  unsuccessful: number;
  violations: number;
  collectedAtUtc: string | null;
  exclusionReason: string | null;
  databases: BackupDatabase[];
}

export interface BackupDatabase {
  sqlInstance: string;
  databaseName: string;
  environment: string | null;
  types: BackupTypeSummary[];
}

export interface BackupTypeSummary {
  backupType: BackupType;
  successful: number;
  unsuccessful: number;
  lastSuccessUtc: string | null;
  maxAgeHours: number | null;
  ruleDescription: string | null;
  isExempt: boolean;
  isViolation: boolean;
}

export interface BackupRun {
  backupType: BackupType;
  status: string | null;
  startTimeUtc: string | null;
  endTimeUtc: string | null;
  collectedAtUtc: string | null;
  durationSec: number | null;
  sizeMB: number | null;
  compressedSizeMB: number | null;
  copyOnly: boolean | null;
  backupPath: string | null;
  errorNumber: number | null;
  errorMessage: string | null;
  jobName: string | null;
  source: string | null;
  sourceId: number | null;
}
