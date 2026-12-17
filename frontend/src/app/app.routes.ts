import { Routes } from '@angular/router';
import { GeneratePage } from './generate/generate-page';
import { JobPage } from './generate/job-page';
import { Placeholder } from './pages/placeholder';
import { SourceDetailPage } from './sources/source-detail';
import { SourcesPage } from './sources/sources-page';

const screen = (path: string, heading: string, summary: string) => ({
  path,
  title: heading,
  component: Placeholder,
  data: { heading, summary },
});

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'sources' },
  { path: 'sources', title: 'Sources', component: SourcesPage },
  { path: 'sources/:id', title: 'Source', component: SourceDetailPage },
  { path: 'generate', title: 'Generate', component: GeneratePage },
  { path: 'generate/:id', title: 'Generated data', component: JobPage },
  screen('reports', 'Reports', 'Review utility and privacy results for a dataset.'),
  screen('approvals', 'Approvals', 'Approve or reject a dataset for release.'),
  screen('catalogue', 'Catalogue', 'Find and download approved datasets.'),
  { path: '**', redirectTo: 'sources' },
];
