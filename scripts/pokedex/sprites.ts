/**
 * Sprite choice for one entry.
 *
 * Preference, per spec: animated Showdown GIFs (PokéAPI `other.showdown`),
 * then Black/White animated GIFs, then HOME renders, then official artwork,
 * so every card always has an image. The female and shiny variants come from
 * the same set as the chosen front sprite, so a card never mixes styles.
 *
 * Every URL is checked against the sprite repo listing (sprite-index.ts);
 * PokéAPI occasionally points at files that don't exist.
 *
 * Sprites are NOT downloaded here. The app loads them from
 * raw.githubusercontent.com and keeps them in a cache-first service-worker
 * cache (the Showdown GIFs alone are ~150 MB, too big to bundle).
 */
import type { Sprites } from '../../src/data/pokedex.ts';
import type { SpriteSet } from './pokeapi.ts';
import { RAW_BASE, type SpriteIndex } from './sprite-index.ts';

export interface SpriteSources {
  sd?: SpriteSet | null;
  bw?: SpriteSet | null;
  home?: SpriteSet | null;
  art?: SpriteSet | null;
}

const TIERS: { key: keyof SpriteSources; animated: boolean }[] = [
  { key: 'sd', animated: true },
  { key: 'bw', animated: true },
  { key: 'home', animated: false },
  { key: 'art', animated: false },
];

const rel = (url: string) => url.slice(RAW_BASE.length);

/**
 * Pick sprites from the best tier whose front sprite exists. Each group in
 * `groups` is tried in turn; within a group, a better tier from any source
 * beats a worse tier from an earlier source (so a form's animated GIF found
 * by path beats its listed still artwork). Later groups are fallbacks, e.g.
 * the parent pokémon's sprite for a form with no image of its own.
 */
export function chooseSprites(
  index: SpriteIndex,
  ...groups: SpriteSources[][]
): (Sprites & { tier: string; bytes: number }) | undefined {
  for (const group of groups) {
    for (const { key, animated } of TIERS) for (const sources of group) {
      const set = sources[key];
      if (!set || !index.has(set.front_default)) continue;
      const pick = (u: string | null | undefined) => (index.has(u) ? rel(u) : undefined);
      const out: Sprites & { tier: string; bytes: number } = {
        front: rel(set.front_default),
        animated,
        tier: key,
        bytes: index.size(set.front_default),
      };
      const female = pick(set.front_female);
      const shiny = pick(set.front_shiny);
      const shinyFemale = pick(set.front_shiny_female);
      if (female) out.female = female;
      if (shiny) out.shiny = shiny;
      if (shinyFemale) out.shinyFemale = shinyFemale;
      return out;
    }
  }
  return undefined;
}
