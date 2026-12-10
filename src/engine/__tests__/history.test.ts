import { describe, expect, it } from 'vitest';
import {
  addAction, basePlusBoosterRound, createDraft, describeAction, keepRerun, newSeedDraft, openFilter,
  renamePlayer, replay, rerunPreview, resetDraft, rewindTo, singleGenRound, statRound, undo,
  type Action, type Rules,
} from '../index.ts';
import { dex, draftWith, roll, take } from './helpers.ts';

const rules = (r: Partial<Rules>): Action => ({ type: 'setRules', rules: r });

describe('createDraft (setup screen)', () => {
  it('clamps the player count to 2–8 and fills default names', () => {
    expect(createDraft({ playerCount: 1 }).playerCount).toBe(2);
    expect(createDraft({ playerCount: 12 }).playerCount).toBe(8);
    expect(createDraft({ playerCount: 3 }).names).toEqual({ p1: 'Player 1', p2: 'Player 2', p3: 'Player 3' });
  });

  it('keeps names typed before the count changed (regression 12, engine side)', () => {
    const d = createDraft({ playerCount: 4, names: { p1: 'Ash', p2: 'Misty', p5: 'Gone' } });
    expect(d.names).toEqual({ p1: 'Ash', p2: 'Misty', p3: 'Player 3', p4: 'Player 4' });
  });

  it('starts with an empty log and the given seed', () => {
    const d = createDraft({ playerCount: 2, seed: 77 });
    expect(d).toMatchObject({ seed: 77, log: [] });
  });
});

describe('undo, rewind, reset', () => {
  const d = draftWith([roll(3), take('c1', 'p1'), roll(3), take('c4', 'p2')]);

  it('undo drops the last action, and the state matches never having done it', () => {
    expect(undo(d).log).toHaveLength(3);
    expect(replay(undo(d), dex)).toEqual(replay(draftWith(d.log.slice(0, 3)), dex));
  });

  it('rewind keeps everything up to and including the chosen step', () => {
    expect(rewindTo(d, 1).log).toEqual(d.log.slice(0, 2));
    expect(rewindTo(d, 0).log).toEqual([d.log[0]]);
  });

  it('never changes the draft passed in', () => {
    undo(d);
    rewindTo(d, 0);
    expect(d.log).toHaveLength(4);
  });

  it('reset keeps the seed; new draft changes it', () => {
    expect(resetDraft(d)).toMatchObject({ seed: d.seed, log: [] });
    const fresh = newSeedDraft(d, 999);
    expect(fresh).toMatchObject({ seed: 999, log: [] });
  });

  it('renaming only changes labels', () => {
    const r = renamePlayer(d, 'p2', 'Brock');
    expect(r.names.p2).toBe('Brock');
    expect(replay(r, dex).cards).toEqual(replay(d, dex).cards);
    expect(renamePlayer(d, 'p2', '   ').names.p2).toBe('Player 2');
  });

  it('addAction appends', () => {
    expect(addAction(d, roll(1)).log).toHaveLength(5);
  });
});

describe('rerun with current rules (regression 13, part 2)', () => {
  // First pick under "leftovers: discard", then the rule changes to "stay".
  const d = draftWith([roll(3), take('c1', 'p1'), rules({ leftovers: 'stay' }), roll(3), take('c4', 'p2')]);

  it('previews every step under the current rules, without touching the draft', () => {
    const before = structuredClone(d);
    const { rules: used, state } = rerunPreview(d, dex);
    expect(used.leftovers).toBe('stay');
    // Under "stay" from the start, the first table's leftovers c2, c3 never get discarded,
    // and the second deal ("clears") discards them instead.
    expect(state.order.discard).toEqual(['c2', 'c3']);
    expect(state.order.table).toEqual(['c5', 'c6']);
    expect(d).toEqual(before);
  });

  it('can preview with edited rules', () => {
    const { state } = rerunPreview(d, dex, { ...replay(d, dex).rules, newDeal: 'add' });
    expect(state.order.table).toEqual(['c2', 'c3', 'c5', 'c6']);
  });

  it('"Keep this version" puts one setRules first, then the non-rule actions', () => {
    const { rules: r, state } = rerunPreview(d, dex);
    const kept = keepRerun(d, r);
    expect(kept.log[0]).toEqual({ type: 'setRules', rules: r });
    expect(kept.log.slice(1)).toEqual(d.log.filter((a) => a.type !== 'setRules'));
    expect(replay(kept, dex).cards).toEqual(state.cards);
    expect(replay(kept, dex).order).toEqual(state.order);
  });
});

describe('quick rounds', () => {
  it('single-gen deals 3 face-up from one generation', () => {
    const st = replay(draftWith(singleGenRound(openFilter(), 4)), dex);
    expect(st.order.table).toHaveLength(3);
    for (const id of st.order.table) expect(dex.get(st.cards[id].mon).gen).toBe(4);
  });

  it('stat round deals 3 with the chosen stat ≥ 130', () => {
    const st = replay(draftWith(statRound(openFilter(), 'spe')), dex);
    for (const id of st.order.table) expect(dex.get(st.cards[id].mon).stats.spe).toBeGreaterThanOrEqual(130);
  });

  it('base + booster: 3 public on the table, 3 boosters only the picker sees', () => {
    const st = replay(draftWith(basePlusBoosterRound(openFilter(), 'p2')), dex);
    expect(st.order.table).toHaveLength(3);
    expect(st.order['boost-p2']).toHaveLength(3);
    for (const id of st.order['boost-p2']) expect(st.cards[id].visibility).toEqual({ kind: 'only', player: 'p2' });
  });

  it('quick rounds use the current filters plus their twist', () => {
    const f = { ...openFilter(), type: 'Fire' };
    const st = replay(draftWith(singleGenRound(f, 1)), dex);
    for (const id of st.order.table) expect(dex.get(st.cards[id].mon).types).toContain('Fire');
  });
});

describe('describeAction (log lines)', () => {
  const d = draftWith([]);
  const zones = replay(d, dex).zones;
  const say = (a: Action) => describeAction(a, d, zones);

  it('describes each action with player and zone names', () => {
    expect(say(roll(3))).toBe('Dealt 3 to Table (Everyone)');
    expect(say(roll(3, 'boost-p2', { kind: 'only', player: 'p2' }, { ...openFilter(), gens: [1] })))
      .toBe("Dealt 3 to Player 2's boosters (Only Player 2) · Gen 1");
    expect(say(take('c2', 'p1'))).toBe('Player 1 took card c2');
    expect(say({ type: 'cover', card: 'c8', by: 'p3' })).toBe('Player 3 covered card c8');
    expect(say({ type: 'cover', card: 'c8', by: 'host' })).toBe('Host covered card c8');
    expect(say({ type: 'show', card: 'c1' })).toBe('Showed card c1 to everyone (cover stays on)');
    expect(say({ type: 'unmask', card: 'c1' })).toBe('Unmasked card c1 (cover removed)');
    expect(say({ type: 'clearZone', zone: 'table' })).toBe('Cleared Table');
    expect(say(rules({ leftovers: 'stay' }))).toBe('Rule: leftovers → stay');
  });
});
