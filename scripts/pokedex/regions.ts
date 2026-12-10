/**
 * Region of origin.
 *  - Regional variants use their variant's region (Dugtrio-Alola → Alola).
 *  - Everything else uses the region its National Dex number belongs to,
 *    which also covers Megas/Gmax (same number as their base species) and
 *    makes Hisui-native species (#899–905) Hisui.
 */
import type { Species } from '@pkmn/dex';
import type { Region } from '../../src/data/pokedex.ts';
import { regionalForme } from './showdown.ts';

/** Last National Dex number of each region, in order. */
const DEX_RANGES: [number, Region][] = [
  [151, 'Kanto'],
  [251, 'Johto'],
  [386, 'Hoenn'],
  [493, 'Sinnoh'],
  [649, 'Unova'],
  [721, 'Kalos'],
  [809, 'Alola'],
  [898, 'Galar'],
  [905, 'Hisui'],
  [1025, 'Paldea'],
];

export function regionByNum(num: number): Region | undefined {
  return DEX_RANGES.find(([last]) => num <= last)?.[1];
}

const VARIANT_REGION: Record<string, Region> = {
  Alola: 'Alola',
  Galar: 'Galar',
  Hisui: 'Hisui',
  Paldea: 'Paldea',
};

export function regionOf(s: Species): Region | undefined {
  const variant = regionalForme(s);
  if (variant) return VARIANT_REGION[variant];
  return regionByNum(s.num);
}
