import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../auth.service';
import { GeneratePage } from './generate-page';

describe('GeneratePage', () => {
  const sources = [
    { id: '1', name: 'Beneficiaries', kind: 'SAMPLE', status: 'APPROVED' },
    { id: '2', name: 'Beneficiary rules', kind: 'SCHEMA_ONLY', status: 'APPROVED' },
    { id: '3', name: 'Not yet', kind: 'SAMPLE', status: 'PENDING' },
  ];

  async function show() {
    TestBed.configureTestingModule({
      imports: [GeneratePage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { has: () => true, username: 'riya' } },
      ],
    });
    const fixture = TestBed.createComponent(GeneratePage);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const page = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
      await fixture.whenStable();
    };
    http.expectOne('/api/v1/sources').flush(sources);
    http.expectOne('/api/v1/jobs').flush([]);
    await settle();

    async function choose(id: string, tables: object[]) {
      const select = page.querySelector('select')!;
      select.value = id;
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      http.expectOne(`/api/v1/sources/${id}`).flush({ schema: { tables, relationships: [] } });
      await settle();
      return [...page.querySelectorAll<HTMLInputElement>('fieldset input')].map((i) => i.value);
    }
    return { page, choose };
  }

  it('offers approved sources of both kinds and leaves out pending ones', async () => {
    const { page } = await show();
    const options = [...page.querySelectorAll('option')].map((o) => o.textContent?.trim());
    expect(options).toEqual([
      'Choose a source',
      'Beneficiaries (sample data)',
      'Beneficiary rules (schema only)',
    ]);
  });

  it('takes the default row counts from the sample, up to the limit', async () => {
    const { page, choose } = await show();
    const counts = await choose('1', [
      { name: 'people', rowCount: 250 },
      { name: 'payments', rowCount: 900000 },
    ]);
    expect(counts).toEqual(['250', '500000']);
    expect(page.querySelector('tfoot')!.textContent).toMatch(/Total\s*900,250\s*500,250/);
    expect(page.textContent).toContain('learns patterns from the sample');
  });

  it('starts at 1000 rows when there is no sample', async () => {
    const { page, choose } = await show();
    expect(await choose('2', [{ name: 'people', rowCount: null }])).toEqual(['1000']);
    expect(page.textContent).toContain('from the rules alone');
  });
});
