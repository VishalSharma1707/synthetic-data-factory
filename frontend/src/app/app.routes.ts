import { Routes } from '@angular/router';
import { Placeholder } from './pages/placeholder';

const screen = (path: string, heading: string, summary: string) => ({
  path,
  title: heading,
  component: Placeholder,
  data: { heading, summary },
});

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'sources' },
  screen('sources', 'Sources', 'Register a schema or an approved sample, and review its keys.'),
  screen('generate', 'Generate', 'Create synthetic tables from a model or from rules.'),
  screen('reports', 'Reports', 'Review utility and privacy results for a dataset.'),
  screen('approvals', 'Approvals', 'Approve or reject a dataset for release.'),
  screen('catalogue', 'Catalogue', 'Find and download approved datasets.'),
  { path: '**', redirectTo: 'sources' },
];
