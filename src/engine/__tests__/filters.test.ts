import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FILTER, matchesFilter, openFilter, poolSize, STAT_KEYS, summarizeFilter, whyNot, whyNotInPool,
  type PoolFilter,
} from '../index.ts';
import { dex, filterFor } from './helpers.ts';

const count = (f: PoolFilter) => dex.entries.filter((m) => matchesFilter(m, f)).length;
const mon = (name: string) => dex.findByName(name)!;

describe('default filter', () => {
  it('is fully open: every Pokédex entry matches', () => {
    expect(count(openFilter())).toBe(dex.entries.length);
  });

  it('openFilter() returns an independent copy', () => {
    const f = openFilter();
    f.gens.pop();
    expect(DEFAULT_FILTER.gens).toHaveLength(9);
  });
});

describe('each filter', () => {
  it('generations', () => {
    const f = filterFor({ gens: [1] });
    expect(matchesFilter(mon('Bulbasaur'), f)).toBe(true);
    expect(matchesFilter(mon('Chikorita'), f)).toBe(false);
    // Forms use the generation they were introduced in.
    expect(matchesFilter(mon('Dugtrio-Alola'), f)).toBe(false);
  });

  it('regions, with regional variants in their variant region', () => {
    const f = filterFor({ regions: ['Alola'] });
    expect(matchesFilter(mon('Dugtrio-Alola'), f)).toBe(true);
    expect(matchesFilter(mon('Dugtrio'), f)).toBe(false);
  });

  it('evolution stage, where "Fully evolved" includes mons that don\'t evolve', () => {
    const final = filterFor({ stage: 'final' });
    expect(matchesFilter(mon('Venusaur'), final)).toBe(true);
    expect(matchesFilter(mon('Rotom-Wash'), final)).toBe(true);
    expect(matchesFilter(mon('Ivysaur'), final)).toBe(false);
    const basic = filterFor({ stage: 'basic' });
    expect(matchesFilter(mon('Bulbasaur'), basic)).toBe(true);
    expect(matchesFilter(mon('Tauros'), basic)).toBe(false);
    const nfe = filterFor({ stage: 'nfe' });
    expect(matchesFilter(mon('Ivysaur'), nfe)).toBe(true);
    expect(matchesFilter(mon('Bulbasaur'), nfe)).toBe(true);
    expect(matchesFilter(mon('Venusaur'), nfe)).toBe(false);
    expect(matchesFilter(mon('Tauros'), filterFor({ stage: 'single' }))).toBe(true);
    expect(matchesFilter(mon('Ivysaur'), filterFor({ stage: 'middle' }))).toBe(true);
  });

  it('forms: default-only overrides the other switches', () => {
    const f = filterFor({ defaultOnly: true });
    expect(matchesFilter(mon('Charizard'), f)).toBe(true);
    for (const n of ['Charizard-Mega-X', 'Charizard-Gmax', 'Dugtrio-Alola', 'Rotom-Wash']) {
      expect(matchesFilter(mon(n), f)).toBe(false);
    }
  });

  it('forms: each switch removes only its own kind', () => {
    expect(matchesFilter(mon('Kyogre-Primal'), filterFor({ megas: false }))).toBe(false);
    expect(matchesFilter(mon('Kyogre'), filterFor({ megas: false }))).toBe(true);
    expect(matchesFilter(mon('Charizard-Gmax'), filterFor({ gmax: false }))).toBe(false);
    expect(matchesFilter(mon('Rotom-Wash'), filterFor({ alternate: false }))).toBe(false);
    expect(matchesFilter(mon('Dugtrio-Alola'), filterFor({ regionalVariants: false }))).toBe(false);
  });

  it('forms: regional variant chips pick which kinds are in', () => {
    const f = filterFor({ variantRegions: ['Alola'] });
    expect(matchesFilter(mon('Dugtrio-Alola'), f)).toBe(true);
    expect(matchesFilter(mon('Meowth-Galar'), f)).toBe(false);
    expect(matchesFilter(mon('Meowth'), f)).toBe(true);
  });

  it('special Pokémon checklist', () => {
    const onlyParadox = filterFor({ special: ['paradox'] });
    expect(count(onlyParadox)).toBe(dex.entries.filter((m) => m.special.includes('paradox')).length);
    expect(matchesFilter(mon('Iron Valiant'), onlyParadox)).toBe(true);
    const noRegular = filterFor({ special: ['subLegendary', 'legendary', 'mythical', 'paradox', 'ultraBeast'] });
    expect(matchesFilter(mon('Pikachu'), noRegular)).toBe(false);
    expect(matchesFilter(mon('Mew'), noRegular)).toBe(true);
  });

  it('type and ability, case-insensitive', () => {
    expect(matchesFilter(mon('Rotom-Wash'), filterFor({ type: 'water' }))).toBe(true);
    expect(matchesFilter(mon('Rotom'), filterFor({ type: 'Water' }))).toBe(false);
    expect(matchesFilter(mon('Rotom'), filterFor({ ability: 'levitate' }))).toBe(true);
    expect(matchesFilter(mon('Pikachu'), filterFor({ ability: 'Levitate' }))).toBe(false);
  });

  it('BST range is inclusive and only applies when switched on', () => {
    const k = mon('Kyogre-Primal'); // BST 770
    expect(matchesFilter(k, filterFor({ bst: { on: true, min: 0, max: 770 } }))).toBe(true);
    expect(matchesFilter(k, filterFor({ bst: { on: true, min: 0, max: 769 } }))).toBe(false);
    expect(matchesFilter(k, filterFor({ bst: { on: false, min: 0, max: 100 } }))).toBe(true);
  });
});

describe('stat filter (regression 9)', () => {
  const statFilter = (stat: PoolFilter['stat']['stat'], min = 130) => filterFor({ stat: { on: true, stat, min } });

  it('"any one stat ≥ 130" means at least one stat ≥ 130', () => {
    const any = dex.entries.filter((m) => matchesFilter(m, statFilter('any')));
    expect(any.every((m) => STAT_KEYS.some((k) => m.stats[k] >= 130))).toBe(true);
    expect(any.length).toBe(dex.entries.filter((m) => STAT_KEYS.some((k) => m.stats[k] >= 130)).length);
  });

  it('"any one stat" always matches at least as many as any single stat', () => {
    const any = count(statFilter('any'));
    for (const k of STAT_KEYS) expect(any).toBeGreaterThanOrEqual(count(statFilter(k)));
  });

  it('is off unless its switch is on', () => {
    expect(count(filterFor({ stat: { on: false, stat: 'any', min: 255 } }))).toBe(dex.entries.length);
  });
});

describe('regression 11: SpA ≥ 150 and "Is it in the pool?"', () => {
  it('with open filters, SpA ≥ 150 includes Kyogre-Primal', () => {
    const f = filterFor({ stat: { on: true, stat: 'spa', min: 150 } });
    expect(matchesFilter(mon('Kyogre-Primal'), f)).toBe(true);
  });

  it('with Megas off and Legendary unchecked, it lists both reasons', () => {
    const f = filterFor({
      megas: false,
      special: ['regular', 'subLegendary', 'mythical', 'paradox', 'ultraBeast'],
    });
    expect(whyNot(mon('Kyogre-Primal'), f)).toEqual([
      'Forms: "Include Mega and Primal forms" is off',
      'Special Pokémon: Legendary is unchecked',
    ]);
  });
});

describe('whyNot', () => {
  it('is empty for a match, and agrees with matchesFilter on random filters', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 40; i++) {
      const f = filterFor({
        gens: [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(() => rnd() > 0.3),
        megas: rnd() > 0.5,
        alternate: rnd() > 0.5,
        stage: (['all', 'final', 'basic', 'nfe'] as const)[Math.floor(rnd() * 4)],
        stat: { on: rnd() > 0.5, stat: 'any', min: Math.floor(rnd() * 160) },
      });
      for (const m of dex.entries) expect(whyNot(m, f).length === 0).toBe(matchesFilter(m, f));
    }
  });

  it('lists every reason, one per filter', () => {
    const f = filterFor({
      gens: [1], regions: ['Kanto'], stage: 'basic', type: 'Fire', ability: 'Blaze',
      stat: { on: true, stat: 'hp', min: 200 }, bst: { on: true, min: 0, max: 300 },
    });
    expect(whyNot(mon('Kyogre'), f)).toEqual([
      'Generations: Gen 3 is off',
      'Regions: Hoenn is off',
      'Evolution stage is set to "First stage"',
      'Type: not Fire',
      "Ability: doesn't have Blaze",
      'Stat: HP is 100, below 200',
      'BST: 670 is outside 0–300',
    ]);
  });

  it('includes "already dealt" when duplicates are off', () => {
    const k = mon('Kyogre');
    const dealt = new Set([k.id]);
    expect(whyNotInPool(k, openFilter(), { dupes: 'block' }, dealt)).toEqual([
      'Already dealt this draft, and duplicates are off',
    ]);
    expect(whyNotInPool(k, openFilter(), { dupes: 'allow' }, dealt)).toEqual([]);
    expect(poolSize(dex, openFilter(), { dupes: 'block' }, dealt)).toBe(dex.entries.length - 1);
  });
});

describe('summarizeFilter', () => {
  it('says "everything" for open filters ("" in short form)', () => {
    expect(summarizeFilter(openFilter())).toBe('everything');
    expect(summarizeFilter(openFilter(), true)).toBe('');
  });

  it('summarizes active filters in panel order', () => {
    expect(summarizeFilter(filterFor({ gens: [1, 2, 3], megas: false, type: 'Water' }))).toBe('Gen 1–3 · no Megas · Water');
    expect(summarizeFilter(filterFor({ gens: [1, 4] }))).toBe('Gen 1,4');
    expect(summarizeFilter(filterFor({ stat: { on: true, stat: 'any', min: 130 } }))).toBe('any stat ≥ 130');
    expect(summarizeFilter(filterFor({ stat: { on: true, stat: 'spa', min: 150 } }))).toBe('SpA ≥ 150');
    expect(summarizeFilter(filterFor({ regionalVariants: false }))).toBe('no regional variants');
    expect(summarizeFilter(filterFor({ special: ['paradox'] }))).toBe('only Paradox');
    expect(summarizeFilter(filterFor({ special: ['regular', 'subLegendary', 'mythical', 'paradox', 'ultraBeast'] }))).toBe('no Legendary');
    expect(summarizeFilter(filterFor({ bst: { on: true, min: 0, max: 500 } }))).toBe('BST 0–500');
  });
});
