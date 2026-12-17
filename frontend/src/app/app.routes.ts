import { Routes } from '@angular/router';
import { GeneratePage } from './generate/generate-page';
import { JobPage } from './generate/job-page';
import { ApprovalsPage } from './release/approvals-page';
import { CataloguePage } from './release/catalogue-page';
import { ReportPage } from './reports/report-page';
import { ReportsPage } from './reports/reports-page';
import { SourceDetailPage } from './sources/source-detail';
import { SourcesPage } from './sources/sources-page';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'sources' },
  { path: 'sources', title: 'Sources', component: SourcesPage },
  { path: 'sources/:id', title: 'Source', component: SourceDetailPage },
  { path: 'generate', title: 'Generate', component: GeneratePage },
  { path: 'generate/:id', title: 'Generated data', component: JobPage },
  { path: 'reports', title: 'Reports', component: ReportsPage },
  { path: 'reports/:id', title: 'Report', component: ReportPage },
  { path: 'approvals', title: 'Approvals', component: ApprovalsPage },
  {
    path: 'approvals/:id',
    title: 'Approve dataset',
    component: JobPage,
    data: { section: 'approvals' },
  },
  { path: 'catalogue', title: 'Catalogue', component: CataloguePage },
  { path: 'catalogue/:id', title: 'Dataset', component: JobPage, data: { section: 'catalogue' } },
  { path: '**', redirectTo: 'sources' },
];
