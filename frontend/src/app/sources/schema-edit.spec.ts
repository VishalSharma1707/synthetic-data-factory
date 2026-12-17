import {
  changedSettings,
  countTables,
  editColumn,
  linkOf,
  setLink,
  setPrimaryKey,
} from './schema-edit';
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

  it('tells which settings of a column are not saved yet', () => {
    const linked = setLink(schema, 'child', 'parent_id', 'parent');
    expect(changedSettings(schema, linked, 'child', 'parent_id')).toEqual(['type', 'link']);
    expect(changedSettings(schema, linked, 'parent', 'id')).toEqual([]);
    const moved = setPrimaryKey(schema, 'parent', 'code');
    expect(changedSettings(schema, moved, 'parent', 'id')).toEqual(['key']);
  });

  it('counts the tables in a schema that is being written', () => {
    expect(countTables('{"tables": [{}, {}]}')).toBe(2);
    expect(countTables('null')).toBe(0);
    expect(countTables('{"tables": [')).toBeNull();
  });

  it('does not change the original', () => {
    editColumn(schema, 'child', 'parent_id', { personal: true });
    expect(schema.tables[1].columns[0].personal).toBe(false);
  });
});
