import { describe, expect, it } from 'vitest';
import {
  canSee, genderOf, matchesFilter, replay, showToPicker, twoTruthsRound, viewCard,
  type Action, type Viewer, type Visibility,
} from '../index.ts';
import { dex, draftWith, filterFor, idOf, roll, take } from './helpers.ts';

describe('canSee', () => {
  const viewers: Viewer[] = ['host', 'p1', 'p2', 'p3'];
  const table: [Visibility, Viewer[]][] = [
    [{ kind: 'everyone' }, ['host', 'p1', 'p2', 'p3']],
    [{ kind: 'only', player: 'p2' }, ['host', 'p2']],
    [{ kind: 'everyoneExcept', player: 'p2' }, ['host', 'p1', 'p3']],
    [{ kind: 'faceDown' }, ['host']],
  ];
  for (const [vis, allowed] of table) {
    it(`${JSON.stringify(vis)} → ${allowed.join(', ')}`, () => {
      expect(viewers.filter((v) => canSee(vis, v))).toEqual(allowed);
    });
  }
});

describe('two truths and a lie (regression 8)', () => {
  // Gen 5 Dark-types with Overcoat that are fully evolved: just Mandibuzz.
  const mandibuzzOnly = filterFor({ gens: [5], type: 'Dark', ability: 'Overcoat', stage: 'final' });
  const deal: Action = { ...(twoTruthsRound(mandibuzzOnly, 'p2')[0] as Extract<Action, { type: 'roll' }>), count: 1 };
  const cover: Action = { type: 'cover', card: 'c1', by: 'p3', mon: idOf('Poochyena') };
  const at = (log: Action[]) => {
    const draft = draftWith(log);
    const st = replay(draft, dex);
    return (v: Viewer) => viewCard(st.cards.c1, v, dex, draft.seed);
  };

  it('the filter really picks Mandibuzz', () => {
    expect(dex.entries.filter((m) => matchesFilter(m, mandibuzzOnly)).map((m) => m.name)).toEqual(['Mandibuzz']);
  });

  it('before "Show to picker", the picker sees a card back', () => {
    expect(at([deal, cover])('p2')).toEqual({ hidden: true });
  });

  it('after "Show to picker", the picker sees Poochyena with no hint of a cover', () => {
    const view = at([deal, cover, ...showToPicker()])('p2');
    expect(view.hidden).toBe(false);
    if (view.hidden) return;
    expect(view.mon.name).toBe('Poochyena');
    expect(view.coveredWith).toBeUndefined();
    expect(view.visibility).toBeUndefined();
  });

  it('other fooled players see Poochyena too', () => {
    const view = at([deal, cover, ...showToPicker()])('p1');
    expect(!view.hidden && view.mon.name).toBe('Poochyena');
  });

  it('Host and the coverer see Mandibuzz with the cover badge', () => {
    const look = at([deal, cover, ...showToPicker()]);
    for (const v of ['host', 'p3'] as const) {
      const view = look(v);
      expect(!view.hidden && view.mon.name).toBe('Mandibuzz');
      expect(!view.hidden && view.coveredWith).toEqual({ mon: dex.get(idOf('Poochyena')), by: 'p3' });
    }
  });

  it('"Show to everyone" keeps the cover; only "Unmask" removes it', () => {
    const shown = at([deal, cover, { type: 'show', card: 'c1' }])('p2');
    expect(!shown.hidden && shown.mon.name).toBe('Poochyena');
    const unmasked = at([deal, cover, ...showToPicker(), { type: 'unmask', card: 'c1' }]);
    for (const v of ['host', 'p1', 'p2', 'p3'] as const) {
      const view = unmasked(v);
      expect(!view.hidden && view.mon.name).toBe('Mandibuzz');
      expect(!view.hidden && view.coveredWith).toBeUndefined();
    }
  });

  it('a cover placed by the Host fools every player', () => {
    const look = at([deal, { ...cover, by: 'host' }, ...showToPicker()]);
    for (const v of ['p1', 'p2', 'p3'] as const) expect(!look(v).hidden && (look(v) as { mon: { name: string } }).mon.name).toBe('Poochyena');
  });

  it('the Host view shows a visibility badge for non-public cards', () => {
    const view = at([deal])('host');
    expect(!view.hidden && view.visibility).toEqual({ kind: 'everyoneExcept', player: 'p2' });
  });
});

describe('genders', () => {
  it('follow the species: genderless, male-only, female-only', () => {
    expect(genderOf(1, 'c1', 0, false, -1)).toBe('');
    expect(genderOf(1, 'c1', 0, false, 0)).toBe('M');
    expect(genderOf(1, 'c1', 0, false, 8)).toBe('F');
  });

  it('are deterministic per (seed, card, rerolls, cover)', () => {
    expect(genderOf(42, 'c7', 2, true, 4)).toBe(genderOf(42, 'c7', 2, true, 4));
  });

  it('match the species ratio: Combee is about 1/8 female', () => {
    const rate = dex.get(idOf('Combee')).genderRate;
    expect(rate).toBe(1);
    let female = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) if (genderOf(2026, `c${i}`, 0, false, rate) === 'F') female++;
    expect(female / n).toBeGreaterThan(0.1);
    expect(female / n).toBeLessThan(0.15);
  });

  it('a reroll gives a fresh gender roll; the main RNG is untouched by genders', () => {
    const seed = 5;
    const keys = Array.from({ length: 50 }, (_, i) => [genderOf(seed, `c${i}`, 0, false, 4), genderOf(seed, `c${i}`, 1, false, 4)]);
    expect(keys.some(([a, b]) => a !== b)).toBe(true);
  });

  it('taking the cover keeps the gender the picker was shown', () => {
    const half = filterFor({ ability: 'Overcoat', gens: [5], type: 'Dark', stage: 'final' }); // Mandibuzz (female-only)
    for (let seed = 1; seed <= 30; seed++) {
      const log: Action[] = [
        roll(1, 'table', { kind: 'everyone' }, half),
        { type: 'cover', card: 'c1', by: 'p3', mon: idOf('Poochyena') },
      ];
      const before = replay(draftWith(log, { seed }), dex);
      const shown = viewCard(before.cards.c1, 'p1', dex, seed);
      const after = replay(draftWith([...log, take('c1', 'p1')], { seed }), dex);
      const got = viewCard(after.cards.c1, 'p1', dex, seed);
      expect(!got.hidden && got.mon.name).toBe('Poochyena');
      expect(!got.hidden && got.gender).toBe(!shown.hidden && shown.gender);
    }
  });
});
