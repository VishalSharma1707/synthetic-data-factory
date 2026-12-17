import { TestBed } from '@angular/core/testing';
import { EXAMPLE_SCHEMA } from '../sources/example';
import { ModelView } from './model-view';

describe('ModelView', () => {
  it('lists the links as text when the browser cannot draw in 3D', async () => {
    // The test browser has no WebGL.
    HTMLCanvasElement.prototype.getContext = () => null;
    const fixture = TestBed.createComponent(ModelView);
    fixture.componentRef.setInput('schema', EXAMPLE_SCHEMA);
    fixture.componentRef.setInput('compact', true);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('The 3D view is not available');
    const list = page.querySelector('.text')!;
    expect(list.classList).not.toContain('sr-only');
    expect(list.textContent).toContain('payment.beneficiary_id → beneficiary.beneficiary_id');
  });
});
