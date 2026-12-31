/**
 * Back-of-the-envelope capacity maths for PostgreSQL tables, using the on-disk
 * layout: 8 KB pages, a 24-byte aligned tuple header, column alignment, a 4-byte
 * line pointer per item, and B-tree pages filled to `fill`. Checked against
 * real relation sizes on PGlite in tests/capacity.test.ts. NULLs, TOAST, dead
 * tuples, WAL and the free-space and visibility maps are not counted.
 */

export const PAGE = 8192;
const PAGE_HEADER = 24;
const BTREE_SPECIAL = 16;
const LINE_POINTER = 4;
const TUPLE_HEADER = 24;
const INDEX_TUPLE_HEADER = 8;

export type Column =
  | { name: string; type: "bigint" | "int" | "float8" | "timestamptz" | "uuid" }
  /** `bytes` is the average stored length, without the length header. */
  | { name: string; type: "text"; bytes: number };

const align = (n: number, to: number) => Math.ceil(n / to) * to;

/** Bytes of the column data once each value is placed on its alignment boundary. */
export function dataBytes(columns: Column[]): number {
  return columns.reduce((at, c) => {
    switch (c.type) {
      case "bigint":
      case "timestamptz":
      case "float8":
        return align(at, 8) + 8;
      case "int":
        return align(at, 4) + 4;
      case "uuid":
        return at + 16;
      case "text":
        // Up to 126 bytes: a 1-byte header and no alignment. Longer: a 4-byte header, int-aligned.
        return c.bytes <= 126 ? at + 1 + c.bytes : align(at, 4) + 4 + c.bytes;
    }
  }, 0);
}

/** `fill` is the table's fillfactor as a fraction: the rest of each page stays free for row versions from updates. */
export function rowsPerPage(columns: Column[], fill = 1): number {
  const item = align(TUPLE_HEADER + dataBytes(columns), 8) + LINE_POINTER;
  const reserved = Math.floor((PAGE * Math.round((1 - fill) * 100)) / 100);
  return Math.floor((PAGE - PAGE_HEADER - reserved) / item);
}

export const tableBytes = (rows: number, columns: Column[], fill = 1) => Math.ceil(rows / rowsPerPage(columns, fill)) * PAGE;

/**
 * B-tree size. `fill` is how full the leaf pages are: about 0.9 when keys only
 * grow (the default fillfactor), about 0.7 when they arrive in random order.
 */
export function indexBytes(rows: number, key: Column[], fill: number): number {
  const item = align(INDEX_TUPLE_HEADER + dataBytes(key), 8) + LINE_POINTER;
  const perPage = Math.floor(((PAGE - PAGE_HEADER - BTREE_SPECIAL) * fill) / item);
  let level = Math.ceil(rows / perPage);
  let pages = level + 1; // plus the meta page
  while (level > 1) {
    level = Math.ceil(level / perPage);
    pages += level;
  }
  return pages * PAGE;
}

export const perSecond = (perDay: number) => perDay / 86_400;

/**
 * A row lock is held until its transaction ends, so writers to one row take
 * turns: this is the most commits per second that row can see.
 */
export const rowWritesPerSecond = (lockHeldMs: number) => 1000 / lockHeldMs;

/** Is an estimate close enough? Interview sizing is judged on magnitude and method, not digits. */
export const closeTo = (answer: number, expected: number, tolerance = 0.2) =>
  Number.isFinite(answer) && Math.abs(answer - expected) <= expected * tolerance;
