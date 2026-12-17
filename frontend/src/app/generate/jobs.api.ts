import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export interface Checks {
  rows: number;
  keys: number;
  links: number;
  rules: number;
  problems: string[];
}
export interface Job {
  id: string;
  sourceId: string;
  sourceName: string;
  mode: 'RULES' | 'MODEL';
  rowCounts: Record<string, number>;
  seed: number;
  status: 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED';
  error: string | null;
  requestedBy: string;
  requestedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  datasetId: string | null;
  checks: Checks | null;
}
export interface Preview {
  table: string;
  columns: string[];
  rows: string[][];
}

/** The server lists at most this many jobs, newest first. */
export const MAX_JOBS = 100;

export const isActive = (job: Job) => job.status === 'QUEUED' || job.status === 'RUNNING';

export const totalRows = (job: Job) =>
  Object.values(job.rowCounts).reduce((sum, count) => sum + count, 0);

/** Whether a column holds only numbers, so that it can be lined up on the right. */
export function isNumeric({ rows }: Preview, column: number): boolean {
  const values = rows.map((row) => row[column]).filter(Boolean);
  return values.length > 0 && values.every((value) => /^-?\d+(\.\d+)?$/.test(value));
}

@Injectable({ providedIn: 'root' })
export class JobsApi {
  private readonly http = inject(HttpClient);

  request(sourceId: string, rowCounts: Record<string, number>, seed: number | null): Promise<Job> {
    return firstValueFrom(this.http.post<Job>('/api/v1/jobs', { sourceId, rowCounts, seed }));
  }
}
