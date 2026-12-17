import { TestBed } from '@angular/core/testing';
import { FileDrop } from './file-drop';

describe('FileDrop', () => {
  it('keeps CSV files, names the rest, and can remove a file again', async () => {
    const fixture = TestBed.createComponent(FileDrop);
    fixture.componentRef.setInput('files', []);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const drop = new Event('drop');
    const files = [new File(['12345'], 'people.CSV'), new File(['x'], 'notes.txt')];
    Object.assign(drop, { dataTransfer: { files } });
    page.querySelector('label')!.dispatchEvent(drop);
    await fixture.whenStable();
    expect(page.querySelector('li')!.textContent).toContain('people.CSV');
    expect(page.querySelector('li')!.textContent).toContain('5 bytes');
    expect(page.querySelector('[role=alert]')!.textContent).toContain('Left out: notes.txt');

    page.querySelector<HTMLButtonElement>('[aria-label="Remove people.CSV"]')!.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.files()).toEqual([]);
  });
});
