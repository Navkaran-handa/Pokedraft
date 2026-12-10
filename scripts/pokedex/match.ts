/**
 * PokéAPI name → Showdown ID.
 *
 * 1. Normalize: try the name as-is, then with common wording differences
 *    rewritten (-male → -m, drop "-cap", "-breed", "-plumage", …).
 * 2. A species' default PokéAPI form often carries a form word Showdown
 *    leaves off (`minior-red-meteor`, `deoxys-normal`); if the name equals
 *    Showdown's base species + its `baseForme`, it's the base species.
 * 3. Otherwise, the override table below decides: either a Showdown ID or an
 *    explicit exclusion with a reason.
 *
 * Anything that falls through all three is "unmatched" and fails the build,
 * so new PokéAPI entries can never slip in (or out) silently.
 */
import { species, toID } from './showdown.ts';

export type MatchResult =
  | { kind: 'showdown'; id: string; how: 'exact' | 'normalized' | 'default form' | 'override' }
  | { kind: 'excluded'; reason: string }
  | { kind: 'unmatched' };

type Override = string | { exclude: string };

/**
 * Exact PokéAPI names that need a hand-made answer. A string is a Showdown ID.
 */
const OVERRIDES: Record<string, Override> = {
  // Default forms PokéAPI names after a gender that Showdown doesn't split.
  'frillish-male': 'frillish',
  'jellicent-male': 'jellicent',
  'pyroar-male': 'pyroar',
  // Maushold: PokéAPI's default is the family of four; Showdown's base is three.
  'maushold-family-of-four': 'mausholdfour',
  'maushold-family-of-three': 'maushold',
  // Forms with different words on each side.
  'necrozma-dusk': 'necrozmaduskmane',
  'necrozma-dawn': 'necrozmadawnwings',
  'rockruff-own-tempo': 'rockruffdusk',
  'zygarde-10': 'zygarde10',
  'darmanitan-galar-standard': 'darmanitangalar',
  // Minior: Showdown's base "Minior" is the Red Core form (Meteor is its
  // in-battle form), so the drafted Minior uses Core stats, as in the prototype.
  'minior-red': 'minior',
  'minior-red-meteor': { exclude: 'Meteor Form (Showdown treats it as in-battle only)' },
  // Xerneas: PokéAPI's Active Mode is the in-battle look of the same Pokémon.
  'xerneas-active': { exclude: 'in-battle only (Active Mode)' },
  'toxtricity-amped-gmax': 'toxtricitygmax',
  'urshifu-single-strike-gmax': 'urshifugmax',
  'ogerpon-wellspring-mask': 'ogerponwellspring',
  'ogerpon-hearthflame-mask': 'ogerponhearthflame',
  'ogerpon-cornerstone-mask': 'ogerponcornerstone',
  // Ability variants that duplicate an entry we already have.
  'greninja-battle-bond': { exclude: 'ability variant of Greninja (Battle Bond)' },
  'zygarde-10-power-construct': { exclude: 'ability variant of Zygarde-10% (Power Construct)' },
  'zygarde-50-power-construct': { exclude: 'ability variant of Zygarde (Power Construct)' },
  // Koraidon/Miraidon ride forms: story-only, not separate Pokémon in battle.
  'koraidon-limited-build': { exclude: 'story-only ride form' },
  'koraidon-sprinting-build': { exclude: 'story-only ride form' },
  'koraidon-swimming-build': { exclude: 'story-only ride form' },
  'koraidon-gliding-build': { exclude: 'story-only ride form' },
  'koraidon-apex-build': { exclude: 'story-only ride form' },
  'miraidon-low-power-mode': { exclude: 'story-only ride form' },
  'miraidon-drive-mode': { exclude: 'story-only ride form' },
  'miraidon-aquatic-mode': { exclude: 'story-only ride form' },
  'miraidon-glide-mode': { exclude: 'story-only ride form' },
  'miraidon-ultimate-mode': { exclude: 'story-only ride form' },
  // Placeholder form with no real equivalent.
  'arceus-unknown': { exclude: 'unused placeholder form (???-type Arceus)' },
};

/** Families of PokéAPI cosmetic forms that Showdown doesn't list at all. */
const PATTERN_EXCLUSIONS: [RegExp, string][] = [
  [/-totem(-|$)/, 'Totem form'],
  [/^alcremie-(?!gmax$)/, 'cosmetic form (Alcremie cream/sweet)'],
  [/^minior-[a-z]+-meteor$/, 'Meteor Form (Showdown treats it as in-battle only)'],
  [/^(scatterbug|spewpa)-/, 'cosmetic form (pattern of a Vivillon pre-evolution)'],
  [/^mothim-/, 'cosmetic form (cloak it was born with)'],
  [/^(frillish|jellicent|pyroar)-female$/, 'female sprite of the same Pokémon (gender is rolled per card)'],
];

/** Generic rewrites, tried in order after the exact name. */
const REWRITES: [RegExp, string][] = [
  [/-male(?=-|$)/, '-m'],
  [/-female(?=-|$)/, '-f'],
  [/-(cap|breed|plumage)$/, ''],
];

/**
 * @param name           PokéAPI pokemon or form name, e.g. "dugtrio-alola"
 * @param defaultOf      the PokéAPI species name, when `name` is that species' default form
 */
export function matchPokeApiName(name: string, defaultOf?: string): MatchResult {
  const o = OVERRIDES[name];
  if (o !== undefined) {
    return typeof o === 'string' ? { kind: 'showdown', id: o, how: 'override' } : { kind: 'excluded', reason: o.exclude };
  }
  for (const [re, reason] of PATTERN_EXCLUSIONS) if (re.test(name)) return { kind: 'excluded', reason };

  // Only accept a Showdown species whose own ID is the one we asked for:
  // Showdown's alias table would otherwise quietly map e.g. "xerneasactive"
  // to Xerneas, hiding a form we should decide about explicitly.
  const byId = (id: string) => {
    const s = species(id);
    return s && s.id === id ? s : undefined;
  };

  const exact = byId(toID(name));
  if (exact) return { kind: 'showdown', id: exact.id, how: 'exact' };

  let rewritten = name;
  for (const [re, to] of REWRITES) rewritten = rewritten.replace(re, to);
  const norm = byId(toID(rewritten));
  if (norm) return { kind: 'showdown', id: norm.id, how: 'normalized' };

  if (defaultOf) {
    // e.g. "minior-red-meteor": base "Minior" with baseForme "Red-Meteor".
    const base = species(toID(defaultOf));
    if (base && base.baseForme && toID(`${base.name}-${base.baseForme}`) === toID(rewritten)) {
      return { kind: 'showdown', id: base.id, how: 'default form' };
    }
  }
  return { kind: 'unmatched' };
}
