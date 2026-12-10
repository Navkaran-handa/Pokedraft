/**
 * Everything we take from Showdown's data (@pkmn/dex):
 *   - which species/forms are draftable at all (the inclusion policy)
 *   - formKind, special category, evolution stage, fixed genders
 *   - Showdown IDs and display names
 *
 * PokéAPI only has is_legendary / is_mythical, which can't tell a
 * Sub-Legendary from a box Legendary, and knows nothing about Paradox or
 * Ultra Beasts; Showdown tags all of that.
 */
import { Dex, type Species } from '@pkmn/dex';
import type { FormKind, Special, Stage } from '../../src/data/pokedex.ts';

/** Showdown's ID normalization: lowercase, alphanumerics only. */
export const toID = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export const species = (idOrName: string): Species | undefined => {
  const s = Dex.species.get(idOrName);
  return s.exists ? s : undefined;
};

/**
 * Forms Showdown treats as real formes but that we still leave out, with the
 * reason shown in the build report. Keep this list short and explained.
 */
export const EXCLUDED_FORMS: Record<string, string> = {
  // Pikachu caps and costumes (spec: exclude).
  pikachucosplay: 'Pikachu costume',
  pikachurockstar: 'Pikachu costume',
  pikachubelle: 'Pikachu costume',
  pikachupopstar: 'Pikachu costume',
  pikachuphd: 'Pikachu costume',
  pikachulibre: 'Pikachu costume',
  pikachuoriginal: 'Pikachu cap',
  pikachuhoenn: 'Pikachu cap',
  pikachusinnoh: 'Pikachu cap',
  pikachuunova: 'Pikachu cap',
  pikachukalos: 'Pikachu cap',
  pikachualola: 'Pikachu cap',
  pikachupartner: 'Pikachu cap',
  pikachuworld: 'Pikachu cap',
  // Vivillon patterns (spec: exclude). Showdown keeps these two as formes
  // because they were event-only, but they're still just wing patterns.
  vivillonfancy: 'Vivillon pattern (cosmetic)',
  vivillonpokeball: 'Vivillon pattern (cosmetic)',
  // Same mon as the base form apart from a hidden "authenticity" flag.
  sinisteaantique: 'cosmetic (authentic/counterfeit teapot)',
  polteageistantique: 'cosmetic (authentic/counterfeit teapot)',
  poltchageistartisan: 'cosmetic (authentic/counterfeit cup)',
  sinistchamasterpiece: 'cosmetic (authentic/counterfeit cup)',
  // Ability-only variant: identical to Greninja apart from Battle Bond.
  greninjabond: 'ability variant of Greninja (Battle Bond)',
  // In-battle only (spec), though Showdown doesn't flag it battleOnly.
  eternatuseternamax: 'in-battle only (Eternamax)',
};

/** Non-standard categories that are never draftable (fan-made, spin-offs). */
const NONSTANDARD_EXCLUDED = new Set(['CAP', 'Custom', 'LGPE', 'Pokestar']);

const isMegaForme = (s: Species) => /(^|-)(Mega|Primal)(-|$)/.test(s.forme);
const isGmaxForme = (s: Species) => s.forme.endsWith('Gmax');
const REGIONAL_FORMES = ['Alola', 'Galar', 'Hisui', 'Paldea'] as const;
export const regionalForme = (s: Species) =>
  REGIONAL_FORMES.find((r) => s.forme.split('-').includes(r));

/**
 * Why a Showdown species is not draftable, or undefined if it is.
 * This is the single inclusion policy for the whole Pokédex.
 */
export function exclusionReason(s: Species): string | undefined {
  if (s.isNonstandard && NONSTANDARD_EXCLUDED.has(s.isNonstandard)) return `non-standard (${s.isNonstandard})`;
  if (EXCLUDED_FORMS[s.id]) return EXCLUDED_FORMS[s.id];
  if (s.forme.includes('Totem')) return 'Totem form';
  const base = Dex.species.get(s.baseSpecies);
  if (base.cosmeticFormes?.includes(s.name)) return 'cosmetic form';
  // Battle-only forms are out, except Mega/Primal/Gmax which have their own filters.
  if (s.battleOnly && !isMegaForme(s) && !isGmaxForme(s)) return `in-battle only (${s.forme})`;
  return undefined;
}

/** All draftable Showdown species, by ID. */
export function draftableSpecies(): Map<string, Species> {
  const out = new Map<string, Species>();
  for (const s of Dex.species.all()) if (!exclusionReason(s)) out.set(s.id, s);
  return out;
}

export function formKindOf(s: Species): FormKind {
  if (!s.forme) return 'default';
  if (isMegaForme(s)) return 'mega';
  if (isGmaxForme(s)) return 'gmax';
  if (regionalForme(s)) return 'regional';
  return 'alternate';
}

/** Showdown tag → our special category. */
const TAGS: Record<string, Special> = {
  'Sub-Legendary': 'subLegendary',
  'Restricted Legendary': 'legendary',
  Mythical: 'mythical',
  Paradox: 'paradox',
  'Ultra Beast': 'ultraBeast',
};

export function specialOf(s: Species): Special[] {
  // Formes normally repeat their base species' tags; fall back to the base just in case.
  const tags = s.tags.length ? s.tags : Dex.species.get(s.baseSpecies).tags;
  return [...new Set(tags.map((t) => TAGS[t]).filter((t): t is Special => !!t))];
}

/**
 * The form whose evolution data decides this entry's stage. Megas and Gmax
 * have no evolution data of their own, so they use the form they change from
 * (e.g. Toxtricity-Low-Key-Gmax → Toxtricity-Low-Key).
 */
function evolutionSource(s: Species): Species {
  if (isMegaForme(s) || isGmaxForme(s)) {
    const from = typeof s.changesFrom === 'string' ? s.changesFrom : s.baseSpecies;
    return Dex.species.get(from);
  }
  return s;
}

/**
 * Evolution stage, from Showdown's form-aware prevo/evos (PokéAPI's evolution
 * chains are per species, so they can't tell Meowth-Galar → Perrserker apart
 * from Meowth → Persian). Only evolutions into draftable forms count.
 */
/**
 * Evolutions Showdown doesn't record (it only links evolutions that happen
 * in the main-series games it simulates). Keyed by the form whose evolution
 * data counts, so Melmetal-Gmax follows Melmetal.
 */
const STAGE_OVERRIDES: Record<string, Stage> = {
  meltan: 'basic', // evolves in Pokémon GO only
  melmetal: 'final',
};

export function stageOf(s: Species, draftable: Map<string, Species>): Stage {
  const src = evolutionSource(s);
  if (STAGE_OVERRIDES[src.id]) return STAGE_OVERRIDES[src.id];
  const evos = (src.evos ?? []).filter((e) => draftable.has(toID(e)));
  const hasPrevo = !!src.prevo;
  if (!hasPrevo && !evos.length) return 'single';
  if (!hasPrevo) return 'basic';
  return evos.length ? 'middle' : 'final';
}

/** Showdown's fixed gender for a form, as a PokéAPI-style rate (eighths female). */
export function fixedGenderRate(s: Species): number | undefined {
  if (s.gender === 'M') return 0;
  if (s.gender === 'F') return 8;
  if (s.gender === 'N') return -1;
  return undefined;
}
