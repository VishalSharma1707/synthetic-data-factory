import { filterRows } from './list-tools';
import { leanOf } from './tilt';

describe('filterRows', () => {
  const rows = [
    { name: 'Retail bank', status: 'APPROVED' },
    { name: 'Village bank', status: 'PENDING' },
    { name: 'Hospital', status: 'APPROVED' },
  ];
  const names = (search: string, status = '') =>
    filterRows(rows, { search, status }, (row) => row.name).map((row) => row.name);

  it('needs every word, in any order and case, and the chosen status', () => {
    expect(names('')).toEqual(['Retail bank', 'Village bank', 'Hospital']);
    expect(names(' BANK retail ')).toEqual(['Retail bank']);
    expect(names('bank', 'PENDING')).toEqual(['Village bank']);
    expect(names('hospital', 'PENDING')).toEqual([]);
  });
});

describe('leanOf', () => {
  it('leans towards the pointer, never beyond its limit', () => {
    expect(leanOf(50, 50, 100, 100)).toEqual({ across: 0, down: 0 });
    expect(leanOf(100, 0, 100, 100)).toEqual({ across: 4, down: 4 });
    expect(leanOf(-500, 999, 100, 100)).toEqual({ across: -4, down: -4 });
  });
});
