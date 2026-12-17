import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService, Role } from '../auth.service';
import { Report } from './datasets.api';
import { ReleasePanel } from './release-panel';

describe('ReleasePanel', () => {
  async function panel(
    username: string,
    role: Role,
    status: string,
    blockers: string[] = [],
    reports: Report[] = [],
  ) {
    TestBed.resetTestingModule().configureTestingModule({
      imports: [ReleasePanel],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { username, has: (r: Role) => r === role } },
      ],
    });
    const fixture = TestBed.createComponent(ReleasePanel);
    fixture.componentRef.setInput('datasetId', '1');
    fixture.detectChanges();
    const dataset = { id: '1', name: 'n', status, mode: 'MODEL', reports, createdBy: 'maker' };
    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/datasets/1')
      .flush({ dataset, blockers });
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  async function buttons(...args: Parameters<typeof panel>) {
    const all = (await panel(...args)).querySelectorAll('button:not(:disabled)');
    return Array.from(all, (b) => b.textContent!.trim());
  }

  it('offers each person only their own next step', async () => {
    expect(await buttons('maker', 'DATA_REQUESTER', 'DRAFT')).toEqual(['Submit for release']);
    expect(await buttons('other', 'DATA_REQUESTER', 'DRAFT')).toEqual([]);
    expect(await buttons('maker', 'PRIVACY_OFFICER', 'SUBMITTED')).toEqual([]);
    expect(await buttons('officer', 'PRIVACY_OFFICER', 'SUBMITTED')).toEqual([
      'Approve and publish',
      'Reject',
    ]);
    expect(await buttons('qa', 'DATA_OWNER', 'PUBLISHED')).toEqual(['Download (zip of CSV files)']);
    expect(await buttons('maker', 'DATA_REQUESTER', 'REJECTED')).toEqual([]);
  });

  it('allows only rejection while something blocks release', async () => {
    const blockers = ['The privacy report did not pass'];
    expect(await buttons('maker', 'DATA_REQUESTER', 'DRAFT', blockers)).toEqual([]);
    expect(await buttons('officer', 'PRIVACY_OFFICER', 'SUBMITTED', blockers)).toEqual(['Reject']);
  });

  it('shows the main numbers of each report, or only the result without them', async () => {
    const text = async (utility: Report['metrics'], privacy: Report['metrics']) => {
      const element = await panel(
        'maker',
        'DATA_REQUESTER',
        'DRAFT',
        ['x'],
        [
          { kind: 'UTILITY', passed: true, metrics: utility },
          { kind: 'PRIVACY', passed: false, metrics: privacy },
        ],
      );
      expect(element.querySelector('a')!.getAttribute('href')).toBe('/reports/1');
      return element.textContent!.replace(/\s+/g, ' ');
    };
    const full = await text(
      { quality: 0.97, threshold: 0.8 },
      { identifiableCopies: 1200, attackAuc: 0.53, threshold: 0.6 },
    );
    expect(full).toContain('passed. Quality 0.970 (the limit is at least 0.800).');
    expect(full).toContain('Identifiable copies: 1,200 (the limit is 0). Attack score 0.530');
    expect(await text({}, {})).toContain('Privacy report: did not pass. See the full reports');
  });
});
