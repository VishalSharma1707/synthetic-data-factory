import { Column, Schema } from './sources.api';

type ExampleColumn = Pick<Column, 'name' | 'dataType'> & Partial<Column>;
interface Example {
  tables: { name: string; columns: ExampleColumn[] }[];
  relationships: Schema['relationships'];
}

/** The schema people start from when they have no data, with made-up tables. */
export const EXAMPLE: Example = {
  tables: [
    {
      name: 'household',
      columns: [
        { name: 'household_id', dataType: 'INTEGER', primaryKey: true },
        { name: 'state', dataType: 'TEXT', provider: 'IN_STATE' },
        { name: 'district', dataType: 'TEXT', provider: 'IN_DISTRICT' },
        { name: 'pin_code', dataType: 'TEXT', provider: 'IN_PINCODE' },
        { name: 'members', dataType: 'INTEGER', rules: { min: 1, max: 12 } },
      ],
    },
    {
      name: 'beneficiary',
      columns: [
        { name: 'beneficiary_id', dataType: 'INTEGER', primaryKey: true },
        { name: 'household_id', dataType: 'INTEGER' },
        { name: 'full_name', dataType: 'TEXT', personal: true, provider: 'IN_NAME' },
        { name: 'gender', dataType: 'CATEGORY', rules: { values: ['F', 'M', 'O'] } },
        {
          name: 'date_of_birth',
          dataType: 'DATE',
          rules: { min: '1945-01-01', max: '2008-12-31' },
        },
      ],
    },
    {
      name: 'payment',
      columns: [
        { name: 'payment_id', dataType: 'INTEGER', primaryKey: true },
        { name: 'beneficiary_id', dataType: 'INTEGER' },
        { name: 'amount', dataType: 'DECIMAL', rules: { min: 500, max: 5000 } },
        { name: 'paid_on', dataType: 'DATE', rules: { min: '2026-01-01', max: '2026-12-31' } },
      ],
    },
  ],
  relationships: [
    {
      childTable: 'beneficiary',
      childColumn: 'household_id',
      parentTable: 'household',
      parentColumn: 'household_id',
    },
    {
      childTable: 'payment',
      childColumn: 'beneficiary_id',
      parentTable: 'beneficiary',
      parentColumn: 'beneficiary_id',
    },
  ],
};

/** The same example with every field filled in, as the server would return it. */
export const EXAMPLE_SCHEMA: Schema = {
  tables: EXAMPLE.tables.map((table) => ({
    name: table.name,
    rowCount: null,
    columns: table.columns.map((column) => ({
      nullable: true,
      primaryKey: false,
      personal: false,
      provider: null,
      rules: {},
      ...column,
    })),
  })),
  relationships: EXAMPLE.relationships,
};
