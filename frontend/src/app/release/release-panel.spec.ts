import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService, Role } from '../auth.service';
import { ReleasePanel } from './release-panel';

describe('ReleasePanel', () => {
  async function buttons(username: string, role: Role, status: string, blockers: string[] = []) {
    TestBed.resetTestingModule().configureTestingModule({
      imports: [ReleasePanel],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { username, has: (r: Role) => r === role } },
      ],
    });
    const fixture = TestBed.createComponent(ReleasePanel);
    fixture.componentRef.setInput('datasetId', '1');
    fixture.detectChanges();
    const dataset = { id: '1', name: 'n', status, mode: 'MODEL', reports: [], createdBy: 'maker' };
    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/datasets/1')
      .flush({ dataset, blockers });
    await fixture.whenStable();
    const all = fixture.nativeElement.querySelectorAll(
      'button:not(:disabled)',
    ) as NodeListOf<HTMLElement>;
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
});
