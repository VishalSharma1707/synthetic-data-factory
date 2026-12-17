import { EXAMPLE_SCHEMA } from '../sources/example';
import { Schema } from '../sources/sources.api';
import { layOut, levelsOf, pickRows, SLAB_WIDTH, SlabRow } from './model-graph';

const schema = (names: string[], links: [child: string, parent: string][]): Schema => ({
  tables: names.map((name) => ({ ...EXAMPLE_SCHEMA.tables[0], name })),
  relationships: links.map(([childTable, parentTable]) => ({
    childTable,
    childColumn: 'household_id',
    parentTable,
    parentColumn: 'household_id',
  })),
});

describe('model graph', () => {
  it('marks keys, links and personal columns', () => {
    const { slabs, wires } = layOut(EXAMPLE_SCHEMA, 2);
    expect(slabs[1].rows.map((row) => row.marks)).toEqual([
      ['key'],
      ['link'],
      ['personal'],
      [],
      [],
    ]);
    expect(wires.map((w) => [w.parent.slab, w.child.slab])).toEqual([
      [0, 1],
      [1, 2],
    ]);
    // The wire leaves the parent at its first row and arrives at the child's second row.
    expect(wires[0].parent.y).toBeGreaterThan(wires[0].child.y);
  });

  it('puts parents before children and survives loops and self-links', () => {
    expect(levelsOf(EXAMPLE_SCHEMA)).toEqual([0, 1, 2]);
    expect(levelsOf(schema(['a', 'b', 'c'], [['b', 'a']]))).toEqual([0, 1, 2]);
    expect(levelsOf(schema(['a'], [['a', 'a']]))).toEqual([0]);
    const loop = schema(
      ['a', 'b'],
      [
        ['a', 'b'],
        ['b', 'a'],
      ],
    );
    expect(layOut(loop, 2).wires.length).toBe(2);
  });

  it('flows sideways in a wide view and downwards in a tall one', () => {
    const wide = layOut(EXAMPLE_SCHEMA, 2).slabs;
    expect(wide[0].x).toBeLessThan(wide[1].x);
    const tall = layOut(EXAMPLE_SCHEMA, 0.7).slabs;
    expect(tall[0].y).toBeGreaterThan(tall[1].y);
    expect(tall[0].x).toBe(tall[1].x);
  });

  it('never lets slabs overlap, from 1 to 20 tables', () => {
    for (let n = 1; n <= 20; n++) {
      const names = Array.from({ length: n }, (_, i) => `t${i}`);
      const links = names.slice(1, 12).map((name): [string, string] => ['t0', name]);
      for (const aspect of [0.7, 1.4, 2.4]) {
        const { slabs } = layOut(schema(names, links), aspect);
        for (const a of slabs)
          for (const b of slabs)
            if (a !== b)
              expect(
                Math.abs(a.x - b.x) >= SLAB_WIDTH ||
                  Math.abs(a.y - b.y) >= (a.height + b.height) / 2,
              ).toBe(true);
      }
    }
  });

  it('keeps marked columns when a table is too long', () => {
    const rows: SlabRow[] = ['a', 'b', 'c', 'd'].map((name) => ({ name, type: 'text', marks: [] }));
    rows[3].marks = ['link'];
    expect(pickRows(rows, 2).map((row) => row.name)).toEqual(['a', 'd']);
  });

  it('draws nothing for an empty schema', () => {
    expect(layOut({ tables: [], relationships: [] }, 1)).toEqual({ slabs: [], wires: [] });
  });
});
