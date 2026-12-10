/**
 * Card genders.
 *
 * Genders are NOT drawn from the draft's main RNG: that would shift every
 * later roll whenever a gender was or wasn't needed. Instead each gender is a
 * pure hash of (seed, card, reroll count, cover-or-not) checked against the
 * species' female ratio. Rerolling a card gives a fresh gender; a cover has
 * its own gender, and keeps it if the cover is what gets taken.
 */
import { hashString, mulberry32 } from './rng.ts';

export type Gender = 'M' | 'F' | '';

/**
 * @param genderRate eighths female (0–8), or -1 for genderless (PokéAPI style)
 */
export function genderOf(
  seed: number,
  cardId: string,
  rerolls: number,
  isCover: boolean,
  genderRate: number,
): Gender {
  if (genderRate < 0) return '';
  if (genderRate === 0) return 'M';
  if (genderRate === 8) return 'F';
  // Key format matches the prototype: "<card>[c]:<rerolls>".
  const key = `${cardId}${isCover ? 'c' : ''}:${rerolls}`;
  return mulberry32(seed ^ hashString(key))() < genderRate / 8 ? 'F' : 'M';
}
