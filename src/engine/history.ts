/**
 * Creating drafts and the history tools: undo, rewind, rerun, reset.
 * All pure: each returns a new Draft and never changes the one passed in.
 */
import type { Dex } from './dex.ts';
import { replay } from './replay.ts';
import { freshSeed } from './rng.ts';
import type { Rules } from './rules.ts';
import {
  MAX_PLAYERS, MIN_PLAYERS, playerIds,
  type Action, type Draft, type DraftState, type PlayerId,
} from './types.ts';

export const defaultName = (p: PlayerId) => `Player ${p.slice(1)}`;

export function createDraft(opts: {
  playerCount: number;
  names?: Partial<Record<PlayerId, string>>;
  seed?: number;
}): Draft {
  const playerCount = Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, Math.round(opts.playerCount)));
  const names = Object.fromEntries(
    playerIds(playerCount).map((p) => [p, opts.names?.[p]?.trim() || defaultName(p)]),
  ) as Record<PlayerId, string>;
  return { seed: opts.seed ?? freshSeed(), playerCount, names, log: [] };
}

export function addAction(draft: Draft, action: Action): Draft {
  return { ...draft, log: [...draft.log, action] };
}

/** Drop the last action. */
export function undo(draft: Draft): Draft {
  return { ...draft, log: draft.log.slice(0, -1) };
}

/** Keep steps 0…`step` (inclusive) and drop everything after. */
export function rewindTo(draft: Draft, step: number): Draft {
  return { ...draft, log: draft.log.slice(0, step + 1) };
}

/** Same players and seed, empty log. */
export function resetDraft(draft: Draft): Draft {
  return { ...draft, log: [] };
}

/** Same players, new seed, empty log. */
export function newSeedDraft(draft: Draft, seed = freshSeed()): Draft {
  return { ...draft, seed, log: [] };
}

/** Names are labels only: renaming never changes the draft's outcome. */
export function renamePlayer(draft: Draft, player: PlayerId, name: string): Draft {
  return { ...draft, names: { ...draft.names, [player]: name.trim() || defaultName(player) } };
}

/**
 * "Rerun with current rules": the whole log replayed with `rules` fixed from
 * the very first step. A preview only: the real draft is untouched until
 * keepRerun(). `rules` defaults to the rules in effect now.
 */
export function rerunPreview(draft: Draft, dex: Dex, rules?: Rules): { rules: Rules; state: DraftState } {
  const fixedRules = rules ?? replay(draft, dex).rules;
  return { rules: fixedRules, state: replay(draft, dex, { fixedRules }) };
}

/** "Keep this version": one setRules at the start, then every non-rule action. */
export function keepRerun(draft: Draft, rules: Rules): Draft {
  return {
    ...draft,
    log: [{ type: 'setRules', rules: { ...rules } }, ...draft.log.filter((a) => a.type !== 'setRules')],
  };
}
