/**
 * Core draft types. A draft is just { seed, players, log }; the state you see
 * is always `replay(draft)`.
 */
import type { PokedexEntry } from '../data/pokedex.ts';
import type { PoolFilter } from './filters.ts';
import type { Rules } from './rules.ts';

export type Mon = PokedexEntry;
/** Showdown ID of a Pokédex entry, e.g. "dugtrioalola". */
export type MonId = string;

/** Stable player IDs p1…pN. Names are labels only and never appear in actions. */
export type PlayerId = `p${number}`;
/** Who performed an action like `cover`: a player, or the Host view. */
export type Actor = PlayerId | 'host';
/** Who's looking at the table. The Host sees everything. */
export type Viewer = PlayerId | 'host';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;

export const playerIds = (count: number): PlayerId[] =>
  Array.from({ length: count }, (_, i) => `p${i + 1}` as PlayerId);

// ---------------------------------------------------------------------------
// Zones
// ---------------------------------------------------------------------------

export type ZoneId = string;
export const TABLE = 'table';
export const DISCARD = 'discard';
export const teamZone = (p: PlayerId): ZoneId => `team-${p}`;
export const boosterZone = (p: PlayerId): ZoneId => `boost-${p}`;

export type ZoneKind = 'table' | 'team' | 'boosters' | 'discard' | 'custom';

export interface Zone {
  id: ZoneId;
  kind: ZoneKind;
  /** Owning player, for team and booster zones. */
  owner?: PlayerId;
  /** Only custom zones have a stored name; the UI names built-in zones. */
  name?: string;
}

export const zoneKind = (id: ZoneId): ZoneKind =>
  id === TABLE ? 'table'
  : id === DISCARD ? 'discard'
  : id.startsWith('team-') ? 'team'
  : id.startsWith('boost-') ? 'boosters'
  : 'custom';

/** A new deal into these zones clears them first (when the newDeal rule says so). */
export const isDealZone = (id: ZoneId) => id === TABLE || id.startsWith('boost-');

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

export type Visibility =
  | { kind: 'everyone' }
  | { kind: 'only'; player: PlayerId }
  | { kind: 'everyoneExcept'; player: PlayerId }
  | { kind: 'faceDown' };

export const EVERYONE: Visibility = { kind: 'everyone' };

export interface Cover {
  mon: MonId;
  by: Actor;
}

export interface Card {
  /** c1, c2, … in deal order. */
  id: string;
  mon: MonId;
  zone: ZoneId;
  visibility: Visibility;
  cover: Cover | null;
  /** The filter the card was dealt (or last rerolled) with. */
  filter: PoolFilter;
  rerolls: number;
  /**
   * Set when a covered card was taken and the picker got the cover: the card
   * keeps the gender the cover had, so nothing visibly changes on pick.
   */
  keptCoverGender: boolean;
}

// ---------------------------------------------------------------------------
// Actions (the log)
// ---------------------------------------------------------------------------

export type Action =
  | { type: 'roll'; filter: PoolFilter; count: number; zone: ZoneId; visibility: Visibility }
  | { type: 'take'; card: string; player: PlayerId }
  /** Cover with a named mon, or (no `mon`) a random one from `filter`, else the card's filter. */
  | { type: 'cover'; card: string; by: Actor; mon?: MonId; filter?: PoolFilter }
  /** Make one card visible to everyone. The cover stays on. */
  | { type: 'show'; card: string }
  /** Make every card in a zone visible to everyone. Covers stay on. */
  | { type: 'showZone'; zone: ZoneId }
  /** Remove the cover and show the real mon to everyone. */
  | { type: 'unmask'; card: string }
  | { type: 'move'; card: string; zone: ZoneId }
  | { type: 'setVisibility'; card: string; visibility: Visibility }
  | { type: 'discard'; card: string }
  /** Redraw the card's mon, from `filter` (the filters at the time) or the card's own. */
  | { type: 'reroll'; card: string; filter?: PoolFilter }
  /** Move every card in a zone to Discard. */
  | { type: 'clearZone'; zone: ZoneId }
  | { type: 'addZone'; id: ZoneId; name: string }
  | { type: 'setRules'; rules: Partial<Rules> };

export type ActionType = Action['type'];

// ---------------------------------------------------------------------------
// Draft + state
// ---------------------------------------------------------------------------

export interface Draft {
  seed: number;
  playerCount: number;
  /** Display names by player ID. Labels only. */
  names: Record<PlayerId, string>;
  log: Action[];
}

export interface DraftState {
  players: PlayerId[];
  /** In display order: table, teams/boosters, custom zones, discard. */
  zones: Zone[];
  /** Card IDs in each zone, in position order (position 1 first). */
  order: Record<ZoneId, string[]>;
  cards: Record<string, Card>;
  /** Rules in effect after the last action. */
  rules: Rules;
  /** Per log step: a note for the log ("only 2 matched"), or '' for none. */
  notes: string[];
  /** Every mon dealt so far (cards, rerolls and covers), for the duplicates rule. */
  dealt: Set<MonId>;
}
