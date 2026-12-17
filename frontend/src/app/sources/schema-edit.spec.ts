import { editColumn, linkOf, setLink, setPrimaryKey } from './schema-edit';
import { Column, Schema } from './sources.api';

const column = (name: string, change: Partial<Column> = {}): Column => ({
  name,
  dataType: 'INTEGER',
  nullable: true,
  primaryKey: false,
  personal: false,
  provider: null,
  rules: {},
  ...change,
});

const schema: Schema = {
  tables: [
    {
      name: 'parent',
      rowCount: 1,
      columns: [column('id', { primaryKey: true }), column('code', { dataType: 'TEXT' })],
    },
    { name: 'child', rowCount: 1, columns: [column('parent_id', { dataType: 'CATEGORY' })] },
  ],
  relationships: [],
};

describe('schema edits', () => {
  it('links a column to the parent key and copies its type', () => {
    const linked = setLink(schema, 'child', 'parent_id', 'parent');
    expect(linkOf(linked, 'child', 'parent_id')).toBe('parent');
    expect(linked.relationships[0].parentColumn).toBe('id');
    expect(linked.tables[1].columns[0].dataType).toBe('INTEGER');
    expect(setLink(linked, 'child', 'parent_id', '').relationships).toEqual([]);
  });

  it('drops links to the old key when the key moves', () => {
    const moved = setPrimaryKey(setLink(schema, 'child', 'parent_id', 'parent'), 'parent', 'code');
    expect(moved.relationships).toEqual([]);
    expect(moved.tables[0].columns.map((c) => c.primaryKey)).toEqual([false, true]);
    expect(moved.tables[0].columns[1].nullable).toBe(false);
  });

  it('does not change the original', () => {
    editColumn(schema, 'child', 'parent_id', { personal: true });
    expect(schema.tables[1].columns[0].personal).toBe(false);
  });
});
