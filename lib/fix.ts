/** Pure helpers for the "Fix the query" mode. */

/** The CREATE TABLE statements of a mission's setup script, for showing the schema next to the editor. */
export function createTables(setup: string | undefined): string[] {
  if (!setup) return [];
  return setup
    .split(";")
    .map((x) => x.trim())
    .filter((x) => /^CREATE TABLE/i.test(x))
    .map((x) => x.replace(/^CREATE TABLE\s+(\w+)\s*\(([\s\S]*)\)$/i, (_m, name: string, cols: string) => `${name} (${cols.replace(/\s+/g, " ").trim()})`));
}

/** Index of the first mission not yet fixed (or the last one when all are). */
export function firstUnfixed(ids: string[], fixed: string[]): number {
  const i = ids.findIndex((id) => !fixed.includes(id));
  return i < 0 ? Math.max(0, ids.length - 1) : i;
}
