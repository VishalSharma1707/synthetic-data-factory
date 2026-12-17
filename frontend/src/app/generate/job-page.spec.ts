import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { JobPage } from './job-page';
import { isNumeric } from './jobs.api';

describe('JobPage', () => {
  async function show(job: object) {
    TestBed.configureTestingModule({
      imports: [JobPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(JobPage);
    fixture.componentRef.setInput('id', '1');
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http
      .expectOne('/api/v1/jobs/1')
      .flush({ sourceName: 'Demo', rowCounts: { a: 2 }, seed: 7, ...job });
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return { http, text: () => fixture.nativeElement.textContent as string };
  }

  it('lines up columns that hold only numbers', () => {
    const table = {
      table: 't',
      columns: [],
      rows: [
        ['1', '2026-01-02', '', '-2.5'],
        ['20', '7', '', ''],
      ],
    };
    expect([0, 1, 2, 3].map((i) => isNumeric(table, i))).toEqual([true, false, false, true]);
  });

  it('shows why a job failed and asks for no preview', async () => {
    const { http, text } = await show({
      status: 'FAILED',
      error: 't.id allows only 2 values',
      datasetId: null,
    });
    expect(text()).toContain('t.id allows only 2 values');
    http.expectNone('/api/v1/jobs/1/preview');
  });

  it('shows the checks and loads the preview when it succeeded', async () => {
    const checks = { rows: 2, keys: 1, links: 0, rules: 3, problems: [] };
    const { http, text } = await show({
      mode: 'MODEL',
      status: 'SUCCEEDED',
      error: null,
      datasetId: '9',
      checks,
    });
    expect(text()).toContain('3 of 3');
    expect(text()).toContain('Learned from sample data, seed 7');
    http.expectOne('/api/v1/jobs/1/preview');
  });
});
