/**
 * Shape of `public/data/pokedex.json`, shared by the build script
 * (scripts/build-pokedex.ts) and the app.
 */

export const REGIONS = [
  'Kanto', 'Johto', 'Hoenn', 'Sinnoh', 'Unova', 'Kalos', 'Alola', 'Galar', 'Hisui', 'Paldea',
] as const;
export type Region = (typeof REGIONS)[number];

/** Position in the evolution line. Megas/Gmax inherit the base form's position. */
export type Stage = 'single' | 'basic' | 'middle' | 'final';

/**
 * default:   the species' standard form
 * mega:      Mega Evolutions and Primal Reversions
 * gmax:      Gigantamax forms
 * regional:  Alolan / Galarian / Hisuian / Paldean variants
 * alternate: everything else that's a real, draftable form (Rotom-Wash, Meowstic-F, …)
 */
export type FormKind = 'default' | 'mega' | 'gmax' | 'regional' | 'alternate';

/** An empty list means a regular Pokémon. */
export type Special = 'subLegendary' | 'legendary' | 'mythical' | 'paradox' | 'ultraBeast';

export interface Stats {
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
  /** Base stat total (sum of the six). */
  bst: number;
}

/** Sprite paths, relative to `PokedexFile.spriteBase`. */
export interface Sprites {
  /** Always present: the best image we have (animated when possible). */
  front: string;
  /** Female variant, only when the species has a visible gender difference. */
  female?: string;
  shiny?: string;
  shinyFemale?: string;
  /** True when `front` is an animated GIF (Showdown or Black/White animated). */
  animated: boolean;
}

export interface PokedexEntry {
  /** Showdown ID, e.g. "dugtrioalola". Used everywhere internally and for export. */
  id: string;
  /** Display name, e.g. "Dugtrio-Alola" (Showdown's name). */
  name: string;
  /** Showdown name of the base species, e.g. "Dugtrio". */
  baseSpecies: string;
  /** National Dex number. */
  num: number;
  /** Generation the species/form was introduced. */
  gen: number;
  region: Region;
  types: string[];
  stats: Stats;
  /** All abilities, hidden ability last. */
  abilities: string[];
  stage: Stage;
  formKind: FormKind;
  special: Special[];
  /** Eighths female (0–8), -1 for genderless. Fixed-gender forms are 0 or 8. */
  genderRate: number;
  sprites: Sprites;
}

export interface PokedexFile {
  /** ISO date the file was generated. */
  generatedAt: string;
  /** Prefix for every sprite path. */
  spriteBase: string;
  count: number;
  entries: PokedexEntry[];
}
