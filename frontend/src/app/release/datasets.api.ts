import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Checks } from '../generate/jobs.api';

export interface Report {
  kind: 'UTILITY' | 'PRIVACY';
  passed: boolean;
  metrics: Record<string, unknown>;
}
export interface Dataset {
  id: string;
  jobId: string;
  name: string;
  description: string;
  status: 'DRAFT' | 'SUBMITTED' | 'PUBLISHED' | 'REJECTED';
  sourceName: string;
  mode: 'RULES' | 'MODEL';
  rowCounts: Record<string, number>;
  checks: Checks;
  reports: Report[];
  createdBy: string;
  createdAt: string;
  submittedAt: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
}
export interface DatasetDetail {
  dataset: Dataset;
  blockers: string[];
}

@Injectable({ providedIn: 'root' })
export class DatasetsApi {
  private readonly http = inject(HttpClient);

  submit(id: string, name: string, description: string): Promise<DatasetDetail> {
    return firstValueFrom(
      this.http.post<DatasetDetail>(`/api/v1/datasets/${id}/submission`, { name, description }),
    );
  }

  decide(id: string, approve: boolean, note: string): Promise<DatasetDetail> {
    return firstValueFrom(
      this.http.post<DatasetDetail>(`/api/v1/datasets/${id}/decision`, { approve, note }),
    );
  }

  /** Fetched with the access token, then handed to the browser: a plain link could not sign in. */
  async download(dataset: Dataset): Promise<void> {
    const file = await firstValueFrom(
      this.http.get(`/api/v1/datasets/${dataset.id}/download`, { responseType: 'blob' }),
    );
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = `${dataset.name}.zip`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  }
}
