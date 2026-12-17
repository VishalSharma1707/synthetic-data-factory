export interface UtilitySummary {
  quality: number;
  threshold: number;
  columnShapes: number;
  columnPairs: number;
  links: number | null;
  familySizes: number | null;
  mlReal: number | null;
  mlSynthetic: number | null;
}
export interface ColumnReport {
  table: string;
  column: string;
  score: number;
  kind: 'number' | 'date' | 'level';
  /** Shares of rows, 0 to 1. A null source is hidden: fewer than 5 source rows have this value. */
  bars: { label: string; source: number | null; synthetic: number }[];
}
export interface PairReport {
  table: string;
  a: string;
  b: string;
  score: number;
}
export interface ModelReport {
  table: string;
  target: string;
  metric: 'AUC' | 'R2';
  real: number;
  synthetic: number;
}
export interface UtilityReport {
  kind: 'UTILITY';
  passed: boolean;
  metrics: {
    summary: UtilitySummary;
    columns: ColumnReport[];
    pairs: PairReport[];
    models: ModelReport[];
  };
}

export interface PrivacySummary {
  identifiableCopies: number;
  attackAuc: number | null;
  threshold: number;
  closerToTraining: number | null;
}
export interface PrivacyTable {
  table: string;
  measured: boolean;
  /** Why the table could not be measured. */
  reason: string | null;
  rows: number;
  identifiableCopies: number;
  commonMatches: number;
  attackAuc: number | null;
  closerToTraining: number | null;
  medianDistance: number | null;
  medianDistanceHoldout: number | null;
  bars: { label: string; synthetic: number; holdout: number }[];
}
export interface PrivacyReport {
  kind: 'PRIVACY';
  passed: boolean;
  metrics: { summary: PrivacySummary; tables: PrivacyTable[] };
}
export type FullReport = UtilityReport | PrivacyReport;

export const score = (value: number | null | undefined) =>
  value == null ? 'not measured' : value.toFixed(3);
