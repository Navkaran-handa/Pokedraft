/** Shared test setup: the real Pokédex and small builders for actions. */
import { readFileSync } from 'node:fs';
import type { PokedexFile } from '../../data/pokedex.ts';
import {
  createDraft, Dex, EVERYONE, openFilter, replay,
  type Action, type Draft, type DraftState, type PlayerId, type PoolFilter, type Visibility, type ZoneId,
} from '../index.ts';

const file = JSON.parse(
  readFileSync(new URL('../../../public/data/pokedex.json', import.meta.url), 'utf8'),
) as PokedexFile;
export const dex = new Dex(file.entries);

/** Showdown ID for a display name; throws on typos so tests fail loudly. */
export function idOf(name: string): string {
  const m = dex.findByName(name);
  if (!m) throw new Error(`No Pokédex entry named ${name}`);
  return m.id;
}

export function draftWith(log: Action[], opts: { seed?: number; players?: number } = {}): Draft {
  return { ...createDraft({ playerCount: opts.players ?? 3, seed: opts.seed ?? 12345 }), log };
}

export function run(log: Action[], opts: { seed?: number; players?: number } = {}): DraftState {
  return replay(draftWith(log, opts), dex);
}

export const roll = (
  count: number,
  zone: ZoneId = 'table',
  visibility: Visibility = EVERYONE,
  filter: PoolFilter = openFilter(),
): Action => ({ type: 'roll', filter, count, zone, visibility });

export const take = (card: string, player: PlayerId = 'p1'): Action => ({ type: 'take', card, player });

/** Mon IDs in a zone, in position order. */
export const monsIn = (st: DraftState, zone: ZoneId) => st.order[zone].map((id) => st.cards[id].mon);

/** A filter that matches exactly one Pokédex entry (asserted by the caller). */
export const filterFor = (patch: Partial<PoolFilter>): PoolFilter => ({ ...openFilter(), ...patch });
