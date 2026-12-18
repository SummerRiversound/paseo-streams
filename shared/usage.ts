/** A usage row as the Usage tab draws it: `width` is the bar's part of its cell, `share` its part of the total. */
export type RankedRow<Row> = Row & { width: number | null; share: number | null };

/**
 * The Usage tab's list: every agent by cost, highest first (the coordinator ranks like any other), unknown
 * costs last. The costliest bar fills its cell; an unknown cost has no bar and stays out of the total.
 */
export function rankUsage<Row extends { costUsd: number | null; archived: boolean }>(rows: readonly Row[]) {
  const known = rows.flatMap((row) => (row.costUsd === null ? [] : [row.costUsd]));
  const totalUsd = known.length > 0 ? known.reduce((sum, cost) => sum + cost, 0) : null;
  const max = Math.max(0, ...known);
  const ranked: RankedRow<Row>[] = [...rows]
    .sort((a, b) => (b.costUsd ?? -1) - (a.costUsd ?? -1))
    .map((row) => ({
      ...row,
      width: row.costUsd === null ? null : max > 0 ? row.costUsd / max : 0,
      share: row.costUsd === null ? null : totalUsd ? row.costUsd / totalUsd : 0,
    }));
  return {
    rows: ranked,
    totalUsd,
    unknown: rows.length - known.length,
    agents: rows.length,
    archived: rows.filter((row) => row.archived).length,
  };
}
