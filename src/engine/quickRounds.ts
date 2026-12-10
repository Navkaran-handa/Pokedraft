/**
 * The four quick rounds from the prototype, as action builders. Each takes
 * the current pool filter and adds its own twist. (Phase 4 turns these into
 * built-in recipes.)
 */
import type { PoolFilter, StatKey } from './filters.ts';
import { boosterZone, EVERYONE, TABLE, type Action, type PlayerId } from './types.ts';

const QUICK_COUNT = 3;
export const STAT_ROUND_MIN = 130;

/** 3 face-up from one generation. */
export const singleGenRound = (filter: PoolFilter, gen: number): Action[] => [
  { type: 'roll', filter: { ...filter, gens: [gen] }, count: QUICK_COUNT, zone: TABLE, visibility: EVERYONE },
];

/** 3 face-up with a 130+ stat (a specific stat, or any one stat). */
export const statRound = (filter: PoolFilter, stat: StatKey | 'any'): Action[] => [
  {
    type: 'roll',
    filter: { ...filter, stat: { on: true, stat, min: STAT_ROUND_MIN } },
    count: QUICK_COUNT,
    zone: TABLE,
    visibility: EVERYONE,
  },
];

/**
 * Two truths and a lie: 3 dealt hidden from the picker. Another player covers
 * one, then showToPicker() reveals the table (covers stay on).
 */
export const twoTruthsRound = (filter: PoolFilter, picker: PlayerId): Action[] => [
  { type: 'roll', filter, count: QUICK_COUNT, zone: TABLE, visibility: { kind: 'everyoneExcept', player: picker } },
];

export const showToPicker = (): Action[] => [{ type: 'showZone', zone: TABLE }];

/** 3 public bases on the table, 3 boosters only the picker sees. */
export const basePlusBoosterRound = (filter: PoolFilter, picker: PlayerId): Action[] => [
  { type: 'roll', filter, count: QUICK_COUNT, zone: TABLE, visibility: EVERYONE },
  { type: 'roll', filter, count: QUICK_COUNT, zone: boosterZone(picker), visibility: { kind: 'only', player: picker } },
];
