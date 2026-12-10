/**
 * What a given viewer sees of a card.
 *
 *  - Host sees everything, including real mons under covers (with a badge).
 *  - A player sees a card if its visibility allows them; otherwise a card back.
 *  - A covered card looks exactly like the cover to everyone except the
 *    player who covered it and the Host. No hint that it's a cover.
 */
import type { Dex } from './dex.ts';
import { genderOf, type Gender } from './gender.ts';
import type { Actor, Card, Mon, Viewer, Visibility } from './types.ts';

export function canSee(v: Visibility, viewer: Viewer): boolean {
  if (viewer === 'host') return true;
  switch (v.kind) {
    case 'everyone': return true;
    case 'only': return v.player === viewer;
    case 'everyoneExcept': return v.player !== viewer;
    case 'faceDown': return false;
  }
}

export type CardView =
  | { hidden: true }
  | {
      hidden: false;
      /** The mon this viewer sees (the cover, for those fooled by it). */
      mon: Mon;
      gender: Gender;
      /** Only for viewers allowed to know: the Host and the coverer. */
      coveredWith?: { mon: Mon; by: Actor };
      /** Host only: who can see this card, when it isn't everyone. */
      visibility?: Visibility;
    };

export function viewCard(card: Card, viewer: Viewer, dex: Dex, seed: number): CardView {
  if (!canSee(card.visibility, viewer)) return { hidden: true };
  const fooled = !!card.cover && viewer !== 'host' && viewer !== card.cover.by;
  const mon = dex.get(fooled ? card.cover!.mon : card.mon);
  const gender = genderOf(seed, card.id, card.rerolls, fooled || card.keptCoverGender, mon.genderRate);
  return {
    hidden: false,
    mon,
    gender,
    ...(card.cover && !fooled ? { coveredWith: { mon: dex.get(card.cover.mon), by: card.cover.by } } : {}),
    ...(viewer === 'host' && card.visibility.kind !== 'everyone' ? { visibility: card.visibility } : {}),
  };
}
