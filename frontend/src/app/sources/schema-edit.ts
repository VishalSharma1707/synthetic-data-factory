import { Column, Relationship, Schema } from './sources.api';

/** Pure edits to a schema. Each returns a new one and keeps related fields consistent. */

export function editColumn(
  schema: Schema,
  table: string,
  column: string,
  change: Partial<Column>,
): Schema {
  return {
    ...schema,
    tables: schema.tables.map((t) =>
      t.name !== table
        ? t
        : { ...t, columns: t.columns.map((c) => (c.name === column ? { ...c, ...change } : c)) },
    ),
  };
}

/** Moves the key, and drops links that pointed at the old one. */
export function setPrimaryKey(schema: Schema, table: string, column: string): Schema {
  return {
    tables: schema.tables.map((t) =>
      t.name !== table
        ? t
        : {
            ...t,
            columns: t.columns.map((c) => ({
              ...c,
              primaryKey: c.name === column,
              nullable: c.name === column ? false : c.nullable,
            })),
          },
    ),
    relationships: schema.relationships.filter(
      (r) => r.parentTable !== table || r.parentColumn === column,
    ),
  };
}

/** Links a column to a parent table's key, or removes its link when parentTable is empty. */
export function setLink(
  schema: Schema,
  table: string,
  column: string,
  parentTable: string,
): Schema {
  const others = schema.relationships.filter(
    (r) => r.childTable !== table || r.childColumn !== column,
  );
  const key = schema.tables.find((t) => t.name === parentTable)?.columns.find((c) => c.primaryKey);
  if (!key) return { ...schema, relationships: others };
  const link: Relationship = {
    childTable: table,
    childColumn: column,
    parentTable,
    parentColumn: key.name,
  };
  return editColumn({ ...schema, relationships: [...others, link] }, table, column, {
    dataType: key.dataType,
  });
}

export function linkOf(schema: Schema, table: string, column: string): string {
  return (
    schema.relationships.find((r) => r.childTable === table && r.childColumn === column)
      ?.parentTable ?? ''
  );
}
