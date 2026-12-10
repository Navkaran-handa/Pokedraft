/**
 * The draw pool: entries matching a filter, minus already-dealt mons when the
 * duplicates rule blocks them. replay() draws from exactly this list, and the
 * UI's "N mons match" and "Is it in the pool?" use it too.
 */
import type { Dex } from './dex.ts';
import { matchesFilter, whyNot, type PoolFilter } from './filters.ts';
import type { Rules } from './rules.ts';
import type { Mon, MonId } from './types.ts';

export function poolFor(dex: Dex, filter: PoolFilter, rules: Pick<Rules, 'dupes'>, dealt: ReadonlySet<MonId>): Mon[] {
  const out = dex.entries.filter((m) => matchesFilter(m, filter));
  // RULE HOOK (pool): dupes
  return rules.dupes === 'block' ? out.filter((m) => !dealt.has(m.id)) : out;
}

export function poolSize(dex: Dex, filter: PoolFilter, rules: Pick<Rules, 'dupes'>, dealt: ReadonlySet<MonId>): number {
  return poolFor(dex, filter, rules, dealt).length;
}

/** "Is it in the pool?": every reason `mon` can't be drawn now (empty = it can). */
export function whyNotInPool(mon: Mon, filter: PoolFilter, rules: Pick<Rules, 'dupes'>, dealt: ReadonlySet<MonId>): string[] {
  return whyNot(mon, filter, rules.dupes === 'block' && dealt.has(mon.id));
}
