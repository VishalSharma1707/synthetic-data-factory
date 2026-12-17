import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export const DATA_TYPES = [
  'INTEGER',
  'DECIMAL',
  'TEXT',
  'CATEGORY',
  'BOOLEAN',
  'DATE',
  'TIMESTAMP',
] as const;
export const PROVIDERS = {
  IN_NAME: 'Indian name',
  IN_PHONE: 'Indian phone',
  EMAIL: 'Email',
  IN_ADDRESS: 'Indian address',
  IN_AADHAAR: 'Aadhaar-like number',
  IN_PAN: 'PAN-like code',
  ACCOUNT_NUMBER: 'Account number',
  IN_STATE: 'State',
  IN_DISTRICT: 'District',
  IN_PINCODE: 'PIN code',
  MASK: 'Placeholder text',
} as const;

export type DataType = (typeof DATA_TYPES)[number];
export type Provider = keyof typeof PROVIDERS;

export interface Column {
  name: string;
  dataType: DataType;
  nullable: boolean;
  primaryKey: boolean;
  personal: boolean;
  provider: Provider | null;
  rules: Record<string, unknown>;
}
export interface Table {
  name: string;
  rowCount: number | null;
  columns: Column[];
}
export interface Relationship {
  childTable: string;
  childColumn: string;
  parentTable: string;
  parentColumn: string;
}
export interface Schema {
  tables: Table[];
  relationships: Relationship[];
}
export interface Source {
  id: string;
  name: string;
  description: string;
  kind: 'SAMPLE' | 'SCHEMA_ONLY';
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdBy: string;
  createdAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  warnings: string[];
}
export interface SourceDetail {
  source: Source;
  schema: Schema;
}

@Injectable({ providedIn: 'root' })
export class SourcesApi {
  private readonly http = inject(HttpClient);

  registerSample(name: string, description: string, files: File[]): Promise<SourceDetail> {
    const form = new FormData();
    form.append('name', name);
    form.append('description', description);
    for (const file of files) form.append('files', file, file.name);
    return firstValueFrom(this.http.post<SourceDetail>('/api/v1/sources/sample', form));
  }

  registerSchema(name: string, description: string, schema: unknown): Promise<SourceDetail> {
    return firstValueFrom(
      this.http.post<SourceDetail>('/api/v1/sources/schema', { name, description, schema }),
    );
  }

  updateSchema(id: string, schema: Schema): Promise<SourceDetail> {
    return firstValueFrom(this.http.put<SourceDetail>(`/api/v1/sources/${id}/schema`, schema));
  }

  decide(id: string, approve: boolean, note: string): Promise<SourceDetail> {
    return firstValueFrom(
      this.http.post<SourceDetail>(`/api/v1/sources/${id}/decision`, { approve, note }),
    );
  }
}

/** The server explains problems in plain words; fall back to something useful when it cannot. */
export function errorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0)
      return 'Could not reach the server. Check your connection and try again.';
    if (error.status === 413) return 'The files are too large. The limit is 100 MB in total.';
    if (error.status === 403 && !error.error?.detail) return 'Your role does not allow this.';
    if (error.error?.detail) return error.error.detail;
  }
  return 'Something went wrong. Please try again.';
}
