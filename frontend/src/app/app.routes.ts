import { Routes } from '@angular/router';
import { HomePage } from './home/home-page';

const jobPage = () => import('./generate/job-page').then((m) => m.JobPage);

export const routes: Routes = [
  { path: '', pathMatch: 'full', title: 'Home', component: HomePage },
  {
    path: 'sources',
    title: 'Sources',
    loadComponent: () => import('./sources/sources-page').then((m) => m.SourcesPage),
  },
  {
    path: 'sources/:id',
    title: 'Source',
    loadComponent: () => import('./sources/source-detail').then((m) => m.SourceDetailPage),
  },
  {
    path: 'generate',
    title: 'Generate',
    loadComponent: () => import('./generate/generate-page').then((m) => m.GeneratePage),
  },
  { path: 'generate/:id', title: 'Generated data', loadComponent: jobPage },
  {
    path: 'reports',
    title: 'Reports',
    loadComponent: () => import('./reports/reports-page').then((m) => m.ReportsPage),
  },
  {
    path: 'reports/:id',
    title: 'Report',
    loadComponent: () => import('./reports/report-page').then((m) => m.ReportPage),
  },
  {
    path: 'approvals',
    title: 'Approvals',
    loadComponent: () => import('./release/approvals-page').then((m) => m.ApprovalsPage),
  },
  {
    path: 'approvals/:id',
    title: 'Approve dataset',
    loadComponent: jobPage,
    data: { section: 'approvals' },
  },
  {
    path: 'catalogue',
    title: 'Catalogue',
    loadComponent: () => import('./release/catalogue-page').then((m) => m.CataloguePage),
  },
  {
    path: 'catalogue/:id',
    title: 'Dataset',
    loadComponent: jobPage,
    data: { section: 'catalogue' },
  },
  { path: '**', redirectTo: '' },
];
