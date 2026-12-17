import { Column, Schema } from '../sources/sources.api';

/** Turns a schema into slabs and wires with places in space. Pure, so it can be tested. */

export type Mark = 'key' | 'link' | 'personal';
export interface SlabRow {
  name: string;
  type: string;
  marks: Mark[];
}
export interface Slab {
  name: string;
  rowCount: number | null;
  columnCount: number;
  rows: SlabRow[];
  /** Columns left out to keep the slab readable. */
  more: number;
  x: number;
  y: number;
  z: number;
  /** Turn around the vertical axis, in radians. */
  turn: number;
  height: number;
}
/** One end of a wire: a slab and the height of the row it touches, from the slab's middle. */
export interface WireEnd {
  slab: number;
  y: number;
}
export interface Wire {
  parent: WireEnd;
  child: WireEnd;
}
export interface ModelGraph {
  slabs: Slab[];
  wires: Wire[];
}

export const SLAB_WIDTH = 3;
export const HEADER = 0.82;
export const ROW = 0.43;
const FOOT = 0.14;
const GAP = 0.55;
const LEVEL_GAP = 1;

export function marksOf(schema: Schema, table: string, column: Column): Mark[] {
  const marks: Mark[] = [];
  if (column.primaryKey) marks.push('key');
  if (schema.relationships.some((r) => r.childTable === table && r.childColumn === column.name))
    marks.push('link');
  if (column.personal) marks.push('personal');
  return marks;
}

/** At most `limit` rows. Keys, links and personal columns are kept first, in their own order. */
export function pickRows(rows: SlabRow[], limit: number): SlabRow[] {
  if (rows.length <= limit) return rows;
  const kept = new Set(
    [
      ...rows.filter((row) => row.marks.length).slice(0, limit),
      ...rows.filter((row) => !row.marks.length),
    ].slice(0, limit),
  );
  return rows.filter((row) => kept.has(row));
}

/** How many links away from a table without parents. Loops and self-links do not count. */
export function levelsOf(schema: Schema): number[] {
  const names = schema.tables.map((t) => t.name);
  const links = schema.relationships.filter(
    (r) =>
      r.childTable !== r.parentTable &&
      names.includes(r.childTable) &&
      names.includes(r.parentTable),
  );
  const known = new Map<string, number>();
  const visit = (name: string, path: string[]): number => {
    if (known.has(name)) return known.get(name)!;
    const parents = links
      .filter((r) => r.childTable === name && !path.includes(r.parentTable))
      .map((r) => visit(r.parentTable, [...path, name]));
    const level = parents.length ? Math.max(...parents) + 1 : 0;
    known.set(name, level);
    return level;
  };
  const levels = names.map((name) => visit(name, [name]));
  if (!links.length) return levels;
  // Tables without any link stand together at the end.
  const last = Math.max(...levels) + 1;
  return levels.map((level, i) =>
    links.some((r) => r.childTable === names[i] || r.parentTable === names[i]) ? level : last,
  );
}

interface Place {
  x: number;
  y: number;
  level: number;
}

/** Fills levels one after another along the flow, wrapping a level after `wrap` slabs. */
function arrange(groups: number[][], heights: number[], wrap: number, across: boolean) {
  const places: Place[] = [];
  let along = 0;
  let widest = 0;
  groups.forEach((group, level) => {
    if (level) along += LEVEL_GAP - GAP;
    for (let i = 0; i < group.length; i += wrap) {
      const line = group.slice(i, i + wrap);
      const sizes = line.map((t) => (across ? heights[t] : SLAB_WIDTH));
      const depth = across ? SLAB_WIDTH : Math.max(...line.map((t) => heights[t]));
      const total = sizes.reduce((sum, size) => sum + size + GAP, -GAP);
      let at = -total / 2;
      line.forEach((t, j) => {
        const middle = at + sizes[j] / 2;
        at += sizes[j] + GAP;
        places[t] = across
          ? { x: along + depth / 2, y: -middle, level }
          : { x: middle, y: -along - depth / 2, level };
      });
      along += depth + GAP;
      widest = Math.max(widest, total);
    }
  });
  along -= GAP;
  const [width, height] = across ? [along, widest] : [widest, along];
  for (const place of places) across ? (place.x -= along / 2) : (place.y += along / 2);
  return { places, width, height };
}

/** Places every table so that the whole model is as large as possible in a view of this shape. */
export function layOut(schema: Schema, aspect: number): ModelGraph {
  const { tables } = schema;
  if (!tables.length) return { slabs: [], wires: [] };
  const limit = tables.length <= 4 ? 8 : tables.length <= 9 ? 6 : 4;
  const shown = tables.map((table) => {
    const rows = table.columns.map((c) => ({
      name: c.name,
      // Types would be too small to read when there are many slabs.
      type: tables.length > 8 ? '' : c.dataType.toLowerCase(),
      marks: marksOf(schema, table.name, c),
    }));
    const picked = rows.length <= limit + 1 ? rows : pickRows(rows, limit);
    return { picked, more: rows.length - picked.length };
  });
  const heights = shown.map(
    ({ picked, more }) => HEADER + (picked.length + (more ? 1 : 0)) * ROW + FOOT,
  );

  const levels = levelsOf(schema);
  const groups: number[][] = Array.from({ length: Math.max(...levels) + 1 }, () => []);
  levels.forEach((level, t) => groups[level].push(t));
  const index = new Map(tables.map((table, i) => [table.name, i]));
  // Children stand in the order of their parents, so that wires cross less.
  for (const [level, group] of groups.entries()) {
    if (!level) continue;
    const before = groups.slice(0, level).flat();
    const rank = (t: number) => {
      const parents = schema.relationships
        .filter((r) => index.get(r.childTable) === t)
        .map((r) => before.indexOf(index.get(r.parentTable) ?? -1))
        .filter((at) => at >= 0);
      return parents.reduce((sum, at) => sum + at, 0) / (parents.length || 1);
    };
    group.sort((a, b) => rank(a) - rank(b));
  }

  let best = arrange(groups, heights, 1, true);
  const need = (a: typeof best) => Math.max(a.height, a.width / aspect);
  for (let wrap = 1; wrap <= tables.length; wrap++)
    for (const across of [true, false]) {
      const next = arrange(groups, heights, wrap, across);
      if (need(next) < need(best) - 1e-6) best = next;
    }

  const half = Math.max(best.width / 2, 1);
  const slabs = tables.map((table, i): Slab => {
    const { x, y, level } = best.places[i];
    const side = best.width > SLAB_WIDTH * 1.5 ? x / half : 0;
    return {
      name: table.name,
      rowCount: table.rowCount,
      columnCount: table.columns.length,
      rows: shown[i].picked,
      more: shown[i].more,
      x,
      y,
      // A shallow arc facing the reader, with neighbouring levels at different depths.
      z: side * side * 0.6 + (level % 2 ? 0.75 : 0),
      turn: -side * 0.22 || 0,
      height: heights[i],
    };
  });

  const end = (name: string, column: string): WireEnd | null => {
    const slab = index.get(name);
    if (slab === undefined) return null;
    const { rows, height } = slabs[slab];
    const row = rows.findIndex((r) => r.name === column);
    return { slab, y: height / 2 - HEADER - ((row < 0 ? rows.length : row) + 0.5) * ROW };
  };
  const wires = schema.relationships.flatMap((r) => {
    const parent = end(r.parentTable, r.parentColumn);
    const child = end(r.childTable, r.childColumn);
    return parent && child ? [{ parent, child }] : [];
  });
  return { slabs, wires };
}
