/**
 * Pool filters: which Pokédex entries a deal, reroll or random cover can draw.
 *
 * A filter is plain JSON and is stored inside each action that uses it, so
 * changing filters later never changes past steps. DEFAULT_FILTER is fully
 * open: nothing is excluded until a player turns something on.
 *
 * ADDING A FILTER
 *   1. Add a field to PoolFilter and an "open" value to DEFAULT_FILTER.
 *   2. Add a check to `exclusions()` below. It returns the reason shown by
 *      "Is it in the pool?", and matchesFilter/whyNot both use it.
 *   3. Optionally add a phrase to summarizeFilter().
 */
import { REGIONS, type Region, type Special, type Stats } from '../data/pokedex.ts';
import type { Mon } from './types.ts';

export type StatKey = Exclude<keyof Stats, 'bst'>;
export const STAT_KEYS: StatKey[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
export const STAT_LABELS: Record<StatKey, string> = {
  hp: 'HP', atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe',
};

export const GENERATIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/** Evolution-stage filter options, in the order the UI lists them. */
export const STAGE_FILTERS = {
  all: { label: 'All stages', test: () => true },
  // "Fully evolved" includes Pokémon that don't evolve at all.
  final: { label: 'Fully evolved', test: (m: Mon) => m.stage === 'final' || m.stage === 'single' },
  basic: { label: 'First stage', test: (m: Mon) => m.stage === 'basic' },
  middle: { label: 'Middle stage', test: (m: Mon) => m.stage === 'middle' },
  nfe: { label: 'Not fully evolved', test: (m: Mon) => m.stage === 'basic' || m.stage === 'middle' },
  single: { label: "Doesn't evolve", test: (m: Mon) => m.stage === 'single' },
} as const;
export type StageFilter = keyof typeof STAGE_FILTERS;

/** Regions that have regional variants, with the chip label for each. */
export const VARIANT_REGIONS: { region: Region; label: string }[] = [
  { region: 'Alola', label: 'Alolan' },
  { region: 'Galar', label: 'Galarian' },
  { region: 'Hisui', label: 'Hisuian' },
  { region: 'Paldea', label: 'Paldean' },
];

/** "Special Pokémon" checklist entries. `regular` means no special category. */
export type SpecialFilter = Special | 'regular';
export const SPECIAL_FILTERS: { id: SpecialFilter; label: string }[] = [
  { id: 'regular', label: 'Regular Pokémon' },
  { id: 'subLegendary', label: 'Sub-Legendary' },
  { id: 'legendary', label: 'Legendary' },
  { id: 'mythical', label: 'Mythical' },
  { id: 'paradox', label: 'Paradox' },
  { id: 'ultraBeast', label: 'Ultra Beasts' },
];

export interface PoolFilter {
  gens: number[];
  regions: Region[];
  stage: StageFilter;
  /** Only each species' default form; overrides the four switches below. */
  defaultOnly: boolean;
  megas: boolean;
  gmax: boolean;
  alternate: boolean;
  regionalVariants: boolean;
  /** Which kinds of regional variant are in, when regionalVariants is on. */
  variantRegions: Region[];
  special: SpecialFilter[];
  /** A type name ("Water"), or null for any. */
  type: string | null;
  /** An ability name ("Levitate"), or null for any. */
  ability: string | null;
  /** "Filter by a stat": a specific stat, or any one stat, at least `min`. */
  stat: { on: boolean; stat: StatKey | 'any'; min: number };
  /** "Filter by BST": base stat total between min and max (inclusive). */
  bst: { on: boolean; min: number; max: number };
}

export const BST_MAX = 800;

export const DEFAULT_FILTER: PoolFilter = {
  gens: [...GENERATIONS],
  regions: [...REGIONS],
  stage: 'all',
  defaultOnly: false,
  megas: true,
  gmax: true,
  alternate: true,
  regionalVariants: true,
  variantRegions: VARIANT_REGIONS.map((v) => v.region),
  special: SPECIAL_FILTERS.map((s) => s.id),
  type: null,
  ability: null,
  stat: { on: false, stat: 'any', min: 130 },
  bst: { on: false, min: 0, max: BST_MAX },
};

/** A fresh, fully open filter (deep copy of DEFAULT_FILTER). */
export const openFilter = (): PoolFilter => structuredClone(DEFAULT_FILTER);

const specialLabel = (id: SpecialFilter) => SPECIAL_FILTERS.find((s) => s.id === id)!.label;
const sameText = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Every reason `mon` is excluded by `f`, in the order the panel lists the
 * filters. Empty means it matches. Shared by matchesFilter and whyNot.
 */
function exclusions(m: Mon, f: PoolFilter): string[] {
  const out: string[] = [];
  if (!f.gens.includes(m.gen)) out.push(`Generations: Gen ${m.gen} is off`);
  if (!f.regions.includes(m.region)) out.push(`Regions: ${m.region} is off`);
  if (!STAGE_FILTERS[f.stage].test(m)) out.push(`Evolution stage is set to "${STAGE_FILTERS[f.stage].label}"`);

  if (f.defaultOnly) {
    if (m.formKind !== 'default') out.push('Forms: "Default forms only" is on');
  } else {
    if (m.formKind === 'mega' && !f.megas) out.push('Forms: "Include Mega and Primal forms" is off');
    if (m.formKind === 'gmax' && !f.gmax) out.push('Forms: "Include Gigantamax" is off');
    if (m.formKind === 'regional' && !(f.regionalVariants && f.variantRegions.includes(m.region))) {
      out.push(f.regionalVariants ? 'Forms: this regional variant is off' : 'Forms: "Include regional variants" is off');
    }
    if (m.formKind === 'alternate' && !f.alternate) out.push('Forms: "Include other alternate forms" is off');
  }

  const kinds: SpecialFilter[] = m.special.length ? m.special : ['regular'];
  if (!kinds.some((k) => f.special.includes(k))) {
    out.push(`Special Pokémon: ${kinds.map(specialLabel).join(' and ')} is unchecked`);
  }

  if (f.type && !m.types.some((t) => sameText(t, f.type!))) out.push(`Type: not ${f.type}`);
  if (f.ability && !m.abilities.some((a) => sameText(a, f.ability!))) out.push(`Ability: doesn't have ${f.ability}`);

  if (f.stat.on) {
    if (f.stat.stat === 'any') {
      if (!STAT_KEYS.some((k) => m.stats[k] >= f.stat.min)) out.push(`Stat: no stat reaches ${f.stat.min}`);
    } else if (m.stats[f.stat.stat] < f.stat.min) {
      out.push(`Stat: ${STAT_LABELS[f.stat.stat]} is ${m.stats[f.stat.stat]}, below ${f.stat.min}`);
    }
  }
  if (f.bst.on && (m.stats.bst < f.bst.min || m.stats.bst > f.bst.max)) {
    out.push(`BST: ${m.stats.bst} is outside ${f.bst.min}–${f.bst.max}`);
  }
  return out;
}

export function matchesFilter(m: Mon, f: PoolFilter): boolean {
  return exclusions(m, f).length === 0;
}

/**
 * Why `mon` can't be drawn right now: every filter that excludes it, plus
 * "already dealt" when duplicates are off and it has been dealt.
 */
export function whyNot(m: Mon, f: PoolFilter, alreadyDealtAndNoDupes = false): string[] {
  const out = exclusions(m, f);
  if (alreadyDealtAndNoDupes) out.push('Already dealt this draft, and duplicates are off');
  return out;
}

/** "1–3" for consecutive numbers, else "1,4,7". */
function span(nums: number[]): string {
  if (!nums.length) return 'none';
  const s = [...nums].sort((a, b) => a - b);
  return s.length > 1 && s[s.length - 1] - s[0] === s.length - 1 ? `${s[0]}–${s[s.length - 1]}` : s.join(',');
}

/**
 * One-line summary of what a filter excludes, e.g. "Gen 1–3 · no Megas · Water".
 * Returns "everything" for an open filter, or "" when `short` is set.
 */
export function summarizeFilter(f: PoolFilter, short = false): string {
  const b: string[] = [];
  if (f.gens.length < GENERATIONS.length) b.push('Gen ' + span(f.gens));
  if (f.regions.length < REGIONS.length) {
    b.push(f.regions.length <= 2 ? f.regions.join(', ') || 'no regions' : `${f.regions.length} regions`);
  }
  if (f.stage !== 'all') b.push(STAGE_FILTERS[f.stage].label.toLowerCase());
  if (f.defaultOnly) b.push('default forms only');
  else {
    if (!f.megas) b.push('no Megas');
    if (!f.gmax) b.push('no Gmax');
    if (!f.alternate) b.push('no alt forms');
    const variants = f.regionalVariants ? f.variantRegions.length : 0;
    if (variants < VARIANT_REGIONS.length) b.push(variants ? `${variants} regional kinds` : 'no regional variants');
  }
  if (f.special.length < SPECIAL_FILTERS.length) {
    const short = (id: SpecialFilter) => specialLabel(id).replace(' Pokémon', '');
    const off = SPECIAL_FILTERS.filter((s) => !f.special.includes(s.id)).map((s) => short(s.id));
    const on = SPECIAL_FILTERS.filter((s) => f.special.includes(s.id)).map((s) => short(s.id));
    b.push(off.length <= 2 ? 'no ' + off.join(' or ') : on.length ? 'only ' + on.join(', ') : 'no special kinds');
  }
  if (f.type) b.push(f.type);
  if (f.ability) b.push(f.ability);
  if (f.stat.on) b.push(f.stat.stat === 'any' ? `any stat ≥ ${f.stat.min}` : `${STAT_LABELS[f.stat.stat]} ≥ ${f.stat.min}`);
  if (f.bst.on && (f.bst.min > 0 || f.bst.max < BST_MAX)) b.push(`BST ${f.bst.min}–${f.bst.max}`);
  return b.join(' · ') || (short ? '' : 'everything');
}
