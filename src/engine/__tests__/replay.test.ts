import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RULES, EVERYONE, matchesFilter, openFilter, replay, RULE_IDS, RULES,
  type Action, type DraftState, type Rules,
} from '../index.ts';
import { dex, draftWith, filterFor, idOf, monsIn, roll, run, take } from './helpers.ts';

const rules = (r: Partial<Rules>): Action => ({ type: 'setRules', rules: r });
/** Gen 1 Dragon types: a tiny pool (Dratini line) for exhaustion tests. */
const tiny = filterFor({ gens: [1], type: 'Dragon' });
const tinySize = dex.entries.filter((m) => matchesFilter(m, tiny)).length;
const sameState = (a: DraftState, b: DraftState) => {
  expect(a.cards).toEqual(b.cards);
  expect(a.order).toEqual(b.order);
  expect(a.notes).toEqual(b.notes);
  expect([...a.dealt]).toEqual([...b.dealt]);
  expect(a.rules).toEqual(b.rules);
};

describe('determinism', () => {
  const log: Action[] = [
    roll(3), roll(3, 'boost-p1', { kind: 'only', player: 'p1' }), take('c2', 'p1'),
    roll(4), { type: 'reroll', card: 'c8' }, { type: 'cover', card: 'c9', by: 'p2' }, take('c9', 'p3'),
  ];

  it('same seed + log gives an identical state', () => {
    sameState(run(log, { seed: 99 }), run(log, { seed: 99 }));
  });

  it('a different seed gives a different draft', () => {
    expect(monsIn(run([roll(6)], { seed: 1 }), 'table')).not.toEqual(monsIn(run([roll(6)], { seed: 2 }), 'table'));
  });

  it('renaming players never changes the outcome', () => {
    const a = draftWith(log);
    const b = { ...a, names: { ...a.names, p1: 'Ash' } };
    sameState(replay(a, dex), replay(b, dex));
  });
});

describe('starting table', () => {
  it('has table, each player\'s team and boosters, then discard', () => {
    const st = run([], { players: 2 });
    expect(st.zones.map((z) => z.id)).toEqual(['table', 'team-p1', 'boost-p1', 'team-p2', 'boost-p2', 'discard']);
    expect(st.rules).toEqual(DEFAULT_RULES);
  });
});

describe('roll', () => {
  it('deals N cards c1…cN into the zone with the given visibility and filter', () => {
    const f = filterFor({ type: 'Water' });
    const vis = { kind: 'everyoneExcept', player: 'p2' } as const;
    const st = run([roll(3, 'table', vis, f)]);
    expect(st.order.table).toEqual(['c1', 'c2', 'c3']);
    for (const id of st.order.table) {
      const c = st.cards[id];
      expect(c.visibility).toEqual(vis);
      expect(c.filter).toEqual(f);
      expect(dex.get(c.mon).types).toContain('Water');
      expect(st.dealt.has(c.mon)).toBe(true);
    }
    expect(new Set(monsIn(st, 'table')).size).toBe(3);
  });

  it('deals what exists and notes "only N matched" when the pool is short', () => {
    const st = run([roll(tinySize + 2, 'table', EVERYONE, tiny)]);
    expect(st.order.table).toHaveLength(tinySize);
    expect(st.notes[0]).toBe(`only ${tinySize} matched`);
  });

  it('pool exhaustion: with duplicates off, a used-up pool deals nothing', () => {
    const st = run([rules({ newDeal: 'add' }), roll(tinySize, 'table', EVERYONE, tiny), roll(2, 'table', EVERYONE, tiny)]);
    expect(st.order.table).toHaveLength(tinySize);
    expect(st.notes[2]).toBe('only 0 matched');
  });
});

describe('rule: newDeal (regression 7)', () => {
  it('"clears": a new deal moves the previous table and boosters to Discard, never Teams', () => {
    const st = run([
      roll(3), roll(3, 'boost-p1'), take('c1', 'p1'), // c1 → team, rest of table → discard
      roll(3), roll(3, 'boost-p1'), roll(3), roll(3, 'boost-p1'),
    ]);
    expect(st.order['team-p1']).toEqual(['c1']);
    expect(st.order.table).toEqual(['c13', 'c14', 'c15']);
    expect(st.order['boost-p1']).toEqual(['c16', 'c17', 'c18']);
    // c2, c3 (leftovers) + c7–c9 (table) + c4–c6 and c10–c12 (boosters)
    expect([...st.order.discard].sort()).toEqual(['c10', 'c11', 'c12', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9']);
  });

  it('"adds": a new deal adds to what is there', () => {
    const st = run([rules({ newDeal: 'add' }), roll(3), roll(2)]);
    expect(st.order.table).toEqual(['c1', 'c2', 'c3', 'c4', 'c5']);
  });

  it('a deal straight into a team never clears it', () => {
    const st = run([roll(2, 'team-p1'), roll(2, 'team-p1')]);
    expect(st.order['team-p1']).toHaveLength(4);
  });
});

describe('rule: dupes', () => {
  it('"never twice" keeps every dealt mon unique', () => {
    const st = run([rules({ newDeal: 'add' }), roll(12), roll(12), roll(12)]);
    const mons = Object.values(st.cards).map((c) => c.mon);
    expect(new Set(mons).size).toBe(36);
  });

  it('"allowed" can deal a mon again', () => {
    const st = run([rules({ dupes: 'allow', newDeal: 'add' }), roll(tinySize, 'table', EVERYONE, tiny), roll(tinySize, 'table', EVERYONE, tiny)]);
    expect(st.order.table).toHaveLength(tinySize * 2);
    expect(st.notes[2]).toBe('');
  });
});

describe('take + rules', () => {
  it('defaults: pick goes face-up to the team, rest of the table to Discard', () => {
    const st = run([roll(3, 'table', { kind: 'faceDown' }), take('c2', 'p2')]);
    expect(st.order['team-p2']).toEqual(['c2']);
    expect(st.cards.c2.visibility).toEqual(EVERYONE);
    expect(st.order.table).toEqual([]);
    expect(st.order.discard).toEqual(['c1', 'c3']);
  });

  it('leftovers "stay": the rest of the table stays', () => {
    const st = run([rules({ leftovers: 'stay' }), roll(3), take('c2', 'p1')]);
    expect(st.order.table).toEqual(['c1', 'c3']);
  });

  it('taking from boosters never clears the table', () => {
    const st = run([roll(3), roll(3, 'boost-p1'), take('c5', 'p1')]);
    expect(st.order.table).toEqual(['c1', 'c2', 'c3']);
    expect(st.order['team-p1']).toEqual(['c5']);
  });

  it('takeVis "private": the pick is hidden in the picker\'s team', () => {
    const st = run([rules({ takeVis: 'private' }), roll(3), take('c1', 'p3')]);
    expect(st.cards.c1.visibility).toEqual({ kind: 'only', player: 'p3' });
  });

  describe('coverTake', () => {
    const covered = (option: Rules['coverTake']) =>
      run([rules({ coverTake: option }), roll(3), { type: 'cover', card: 'c2', by: 'p3', mon: idOf('Poochyena') }, take('c2', 'p1')]);

    it('"the cover": the picker gets the cover', () => {
      const st = covered('cover');
      expect(st.cards.c2.mon).toBe(idOf('Poochyena'));
      expect(st.cards.c2.cover).toBeNull();
      expect(st.cards.c2.keptCoverGender).toBe(true);
      expect(st.order['team-p1']).toEqual(['c2']);
      expect(st.notes[3]).toBe('took the lie: Poochyena');
    });

    it('"the real mon": the picker gets what was underneath', () => {
      const real = run([roll(3)]).cards.c2.mon;
      const st = covered('under');
      expect(st.cards.c2.mon).toBe(real);
      expect(st.cards.c2.keptCoverGender).toBe(false);
      expect(st.notes[3]).toBe(`got the real ${dex.get(real).name}`);
    });

    it('"nothing": the card is burned to Discard', () => {
      const st = covered('nothing');
      expect(st.order['team-p1']).toEqual([]);
      expect(st.order.discard).toContain('c2');
      expect(st.cards.c2.cover).toBeNull();
      expect(st.notes[3]).toBe('burned, got nothing');
    });
  });

  describe('pair "by position"', () => {
    const paired = [rules({ pair: 'position' }), roll(3), roll(3, 'boost-p1', { kind: 'only', player: 'p1' })];

    it('a table pick brings the picker\'s booster in the same position', () => {
      const st = run([...paired, take('c2', 'p1')]);
      expect(st.order['team-p1']).toEqual(['c2', 'c5']);
      expect(st.cards.c5.visibility).toEqual(EVERYONE);
      expect(st.notes[3]).toBe(`paired with ${dex.get(st.cards.c5.mon).name}`);
      // Leftovers rule: rest of table and the unpaired boosters go to discard.
      expect(st.order.table).toEqual([]);
      expect(st.order['boost-p1']).toEqual([]);
    });

    it('the booster lands with the pick\'s visibility', () => {
      const st = run([rules({ takeVis: 'private' }), ...paired, take('c3', 'p1')]);
      expect(st.cards.c6.visibility).toEqual({ kind: 'only', player: 'p1' });
    });

    it('with leftovers staying, unpaired boosters stay too', () => {
      const st = run([rules({ leftovers: 'stay' }), ...paired, take('c1', 'p1')]);
      expect(st.order['boost-p1']).toEqual(['c5', 'c6']);
    });

    it('"not paired" leaves boosters alone', () => {
      const st = run([roll(3), roll(3, 'boost-p1'), take('c1', 'p1')]);
      expect(st.order['boost-p1']).toEqual(['c4', 'c5', 'c6']);
    });
  });
});

describe('rules apply only from the next action (regression 13, part 1)', () => {
  it('earlier steps keep the rules they ran under', () => {
    const st = run([roll(3), take('c1', 'p1'), rules({ leftovers: 'stay' }), roll(3), take('c4', 'p2')]);
    expect(st.order.discard).toEqual(['c2', 'c3']); // first pick ran under "discard"
    expect(st.order.table).toEqual(['c5', 'c6']); // second ran under "stay"
    expect(st.rules.leftovers).toBe('stay');
  });

  it('ignores unknown rules and invalid values', () => {
    const st = run([{ type: 'setRules', rules: { leftovers: 'banana', nope: 'x' } as never }]);
    expect(st.rules).toEqual(DEFAULT_RULES);
  });

  it('every rule in the registry has a valid default', () => {
    for (const id of RULE_IDS) expect(RULES[id].options.map((o) => o.value)).toContain(DEFAULT_RULES[id]);
  });
});

describe('reroll (regression 5)', () => {
  it('draws from the filters at the time of the reroll', () => {
    const low = filterFor({ bst: { on: true, min: 0, max: 500 } });
    const high = filterFor({ bst: { on: true, min: 600, max: 800 } });
    const st = run([roll(1, 'table', EVERYONE, low), { type: 'reroll', card: 'c1', filter: high }]);
    expect(dex.get(st.cards.c1.mon).stats.bst).toBeGreaterThanOrEqual(600);
    expect(st.cards.c1.filter).toEqual(high);
    expect(st.cards.c1.rerolls).toBe(1);
  });

  it('without a filter, uses the card\'s stored filter', () => {
    const st = run([roll(1, 'table', EVERYONE, filterFor({ type: 'Ghost' })), { type: 'reroll', card: 'c1' }]);
    expect(dex.get(st.cards.c1.mon).types).toContain('Ghost');
  });

  it('notes "pool empty" and keeps the card when nothing is left', () => {
    const st = run([roll(tinySize, 'table', EVERYONE, tiny), { type: 'reroll', card: 'c1' }]);
    expect(st.notes[1]).toBe('pool empty');
    expect(st.cards.c1.rerolls).toBe(0);
  });
});

describe('cover', () => {
  it('with a named mon', () => {
    const st = run([roll(1), { type: 'cover', card: 'c1', by: 'p2', mon: idOf('Poochyena') }]);
    expect(st.cards.c1.cover).toEqual({ mon: idOf('Poochyena'), by: 'p2' });
    expect(st.dealt.has(idOf('Poochyena'))).toBe(true);
  });

  it('random, from the filters at the time of the action', () => {
    const st = run([roll(1), { type: 'cover', card: 'c1', by: 'host', filter: filterFor({ type: 'Ice' }) }]);
    expect(dex.get(st.cards.c1.cover!.mon).types).toContain('Ice');
  });

  it('random cover from an empty pool notes "pool empty"', () => {
    const st = run([roll(tinySize, 'table', EVERYONE, tiny), { type: 'cover', card: 'c1', by: 'p1' }]);
    expect(st.cards.c1.cover).toBeNull();
    expect(st.notes[1]).toBe('pool empty');
  });

  it('an unknown mon is refused with a note', () => {
    const st = run([roll(1), { type: 'cover', card: 'c1', by: 'p1', mon: 'missingno' }]);
    expect(st.cards.c1.cover).toBeNull();
    expect(st.notes[1]).toBe('unknown Pokémon');
  });
});

describe('show, showZone, unmask', () => {
  const base: Action[] = [roll(3, 'table', { kind: 'faceDown' }), { type: 'cover', card: 'c1', by: 'p1', mon: idOf('Poochyena') }];

  it('show makes one card visible to everyone and keeps the cover', () => {
    const st = run([...base, { type: 'show', card: 'c1' }]);
    expect(st.cards.c1.visibility).toEqual(EVERYONE);
    expect(st.cards.c1.cover).not.toBeNull();
    expect(st.cards.c2.visibility).toEqual({ kind: 'faceDown' });
  });

  it('showZone shows a whole zone, covers stay on', () => {
    const st = run([...base, { type: 'showZone', zone: 'table' }]);
    for (const id of st.order.table) expect(st.cards[id].visibility).toEqual(EVERYONE);
    expect(st.cards.c1.cover).not.toBeNull();
  });

  it('unmask removes the cover and shows the real mon', () => {
    const st = run([...base, { type: 'unmask', card: 'c1' }]);
    expect(st.cards.c1.cover).toBeNull();
    expect(st.cards.c1.visibility).toEqual(EVERYONE);
  });
});

describe('move, setVisibility, discard', () => {
  it('move appends the card to the end of the target zone', () => {
    const st = run([roll(2, 'team-p1'), roll(3), { type: 'move', card: 'c3', zone: 'team-p1' }]);
    expect(st.order['team-p1']).toEqual(['c1', 'c2', 'c3']);
    expect(st.order.table).toEqual(['c4', 'c5']);
  });

  it('setVisibility', () => {
    const st = run([roll(1), { type: 'setVisibility', card: 'c1', visibility: { kind: 'only', player: 'p2' } }]);
    expect(st.cards.c1.visibility).toEqual({ kind: 'only', player: 'p2' });
  });

  it('discard', () => {
    const st = run([roll(2), { type: 'discard', card: 'c1' }]);
    expect(st.order.discard).toEqual(['c1']);
    expect(st.order.table).toEqual(['c2']);
  });

  it('actions on a card that doesn\'t exist are skipped with a note', () => {
    const st = run([{ type: 'discard', card: 'c9' }]);
    expect(st.notes[0]).toBe('card no longer exists');
  });
});

describe('clearZone (regression 1)', () => {
  it('clears the table to Discard and never touches any team', () => {
    const st = run([rules({ leftovers: 'stay' }), roll(2, 'team-p1'), roll(3), take('c3', 'p2'), { type: 'clearZone', zone: 'table' }]);
    expect(st.order.table).toEqual([]);
    expect(st.order['team-p1']).toEqual(['c1', 'c2']);
    expect(st.order['team-p2']).toEqual(['c3']);
    expect(st.order.discard).toEqual(['c4', 'c5']);
  });

  it('refuses to clear a team', () => {
    const st = run([roll(2, 'team-p1'), { type: 'clearZone', zone: 'team-p1' }]);
    expect(st.order['team-p1']).toEqual(['c1', 'c2']);
    expect(st.notes[1]).toBe("teams can't be cleared");
  });

  it('clears boosters and custom zones', () => {
    const st = run([
      { type: 'addZone', id: 'z1', name: 'Bench' }, roll(2, 'z1'), roll(2, 'boost-p2'),
      { type: 'clearZone', zone: 'z1' }, { type: 'clearZone', zone: 'boost-p2' },
    ]);
    expect(st.order.z1).toEqual([]);
    expect(st.order['boost-p2']).toEqual([]);
    expect(st.order.discard).toHaveLength(4);
  });
});

describe('addZone', () => {
  it('adds a custom zone just before Discard', () => {
    const st = run([{ type: 'addZone', id: 'z1', name: 'Bench' }], { players: 2 });
    expect(st.zones.map((z) => z.id).slice(-2)).toEqual(['z1', 'discard']);
    expect(st.zones.find((z) => z.id === 'z1')).toEqual({ id: 'z1', kind: 'custom', name: 'Bench' });
  });

  it('refuses a duplicate zone id', () => {
    const st = run([{ type: 'addZone', id: 'table', name: 'X' }]);
    expect(st.notes[0]).toBe('zone already exists');
    expect(st.zones.filter((z) => z.id === 'table')).toHaveLength(1);
  });
});

describe('positions (regression 4, engine side)', () => {
  it('face-down cards keep their place in zone order', () => {
    const st = run([rules({ newDeal: 'add' }), roll(1), roll(1, 'table', { kind: 'faceDown' }), roll(1)]);
    expect(st.order.table).toEqual(['c1', 'c2', 'c3']); // c2 (face-down) is position 2
  });
});

it('the filter used by a deal is stored, so later filter changes never affect it', () => {
  const f = openFilter();
  const st = run([roll(1, 'table', EVERYONE, f)]);
  expect(st.cards.c1.filter).toEqual(openFilter());
});
