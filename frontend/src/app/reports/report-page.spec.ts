import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ReportPage } from './report-page';
import { FullReport } from './reports.api';

const utility: FullReport = {
  kind: 'UTILITY',
  passed: true,
  metrics: {
    summary: {
      quality: 0.97,
      threshold: 0.8,
      columnShapes: 0.98,
      columnPairs: 0.96,
      links: null,
      familySizes: null,
      mlReal: 0.91,
      mlSynthetic: 0.89,
    },
    columns: Array.from({ length: 7 }, (_, i) => ({
      table: 'customer',
      column: `c${i}`,
      score: 0.99 - i / 100,
      kind: 'level' as const,
      bars: [
        { label: 'North', source: 0.5, synthetic: 0.42 },
        { label: 'Rare', source: null, synthetic: 0.01 },
      ],
    })),
    pairs: [
      { table: 'customer', a: 'c0', b: 'c1', score: 0.9512 },
      { table: 'customer', a: 'c0', b: 'c2', score: 0.55 },
      { table: 'customer', a: 'c1', b: 'c2', score: 0.85 },
    ],
    models: [{ table: 'customer', target: 'c0', metric: 'AUC', real: 0.91, synthetic: 0.89 }],
  },
};
const privacy: FullReport = {
  kind: 'PRIVACY',
  passed: false,
  metrics: {
    summary: { identifiableCopies: 2, attackAuc: 0.53, threshold: 0.6, closerToTraining: 0.51 },
    tables: [
      {
        table: 'customer',
        measured: true,
        reason: null,
        rows: 12000,
        identifiableCopies: 2,
        commonMatches: 1500,
        attackAuc: 0.53,
        closerToTraining: 0.51,
        medianDistance: 0.2,
        medianDistanceHoldout: 0.21,
        bars: [{ label: '0 to 0.1', synthetic: 0.3, holdout: 0.28 }],
      },
      {
        table: 'branch',
        measured: false,
        reason: 'Too few rows.',
        rows: 8,
        identifiableCopies: 0,
        commonMatches: 0,
        attackAuc: null,
        closerToTraining: null,
        medianDistance: null,
        medianDistanceHoldout: null,
        bars: [],
      },
    ],
  },
};

describe('ReportPage', () => {
  async function open(reports: FullReport[]) {
    TestBed.configureTestingModule({
      imports: [ReportPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(ReportPage);
    fixture.componentRef.setInput('id', '1');
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/v1/datasets/1/reports').flush(reports);
    http
      .expectOne('/api/v1/datasets/1')
      .flush({ dataset: { name: 'Bank', sourceName: 'Bank', jobId: '9' }, blockers: [] });
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    return { fixture, page, text: page.textContent!.replace(/\s+/g, ' ') };
  }

  it('shows both reports, hidden shares and tables that were not measured', async () => {
    const { fixture, page, text } = await open([utility, privacy]);

    expect(text).toContain('✓ Passed');
    expect(text).toContain('Overall quality is 0.970. The limit is at least 0.800.');
    expect(text).toContain('✕ Did not pass');
    expect(text).toContain('0.50 is a coin flip, the limit is 0.60');
    expect(text).toContain('12,000');
    expect(text).toContain('branch: the attack score and distances were not measured. Too few');

    const cells = page.querySelectorAll('app-pair-heatmap tbody td');
    expect(Array.from(cells, (c) => c.textContent)).toEqual(['0.951', '', '0.550', '0.850']);

    const charts = () => page.querySelectorAll('app-share-chart');
    expect(charts().length).toBe(6 + 1);
    expect(charts()[0].querySelector('[role=img]')!.getAttribute('aria-label')).toBe(
      'customer, c6. Largest difference: North, 50% real and 42% synthetic.',
    );
    expect(charts()[0].querySelector('tbody')!.textContent).toContain('Rarehidden1%');

    page.querySelector<HTMLButtonElement>('button')!.click();
    await fixture.whenStable();
    expect(charts().length).toBe(7 + 1);
  });

  it('says why there is nothing to show', async () => {
    const { text } = await open([]);
    expect(text).toContain('No reports for this dataset');
    expect(text).toContain('Data made from rules alone needs none');
  });
});
