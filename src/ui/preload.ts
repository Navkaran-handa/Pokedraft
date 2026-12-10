/**
 * Sprite prefetching, so rerolls, covers and deals show their sprite at once.
 *
 * Every random draw comes from the draft's seed, so the result of the *next*
 * reroll, random cover or roll is already known: replay the draft with that
 * action appended, see which cards change, and start downloading their sprites
 * before the button is pressed. The service worker keeps each download, so
 * when the real action happens the image is already on the device.
 */
import { useEffect } from 'react';
import { useApp } from '../app/AppContext.tsx';
import { addAction, replay, type Action, type Dex, type DraftState, type MonId } from '../engine/index.ts';

/** Keep recent Image objects alive so in-flight downloads aren't dropped. */
const MAX_KEPT = 120;
const kept = new Map<string, HTMLImageElement>();

export function preloadUrl(url: string): void {
  if (kept.has(url)) return;
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  kept.set(url, img);
  if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value!);
}

/** Both sprites a mon can show (male/genderless and female). */
export function preloadMon(dex: Dex, base: string, id: MonId): void {
  const mon = dex.get(id);
  preloadUrl(base + mon.sprites.front);
  if (mon.sprites.female) preloadUrl(base + mon.sprites.female);
}

/** Mons (real and cover) on cards that are new or changed between two states. */
function changedMons(before: DraftState, after: DraftState): MonId[] {
  const out: MonId[] = [];
  for (const [id, card] of Object.entries(after.cards)) {
    const old = before.cards[id];
    if (!old || old.mon !== card.mon) out.push(card.mon);
    if (card.cover && (!old || old.cover?.mon !== card.cover.mon)) out.push(card.cover.mon);
  }
  return out;
}

const idle = (fn: () => void): (() => void) => {
  if (typeof requestIdleCallback === 'function') {
    const h = requestIdleCallback(fn, { timeout: 300 });
    return () => cancelIdleCallback(h);
  }
  const t = setTimeout(fn, 50);
  return () => clearTimeout(t);
};

/**
 * Prefetch the sprites each of these actions would reveal if it were done next.
 * An entry can be a chain (e.g. three rerolls in a row) to look further ahead,
 * so clicking quickly doesn't outrun the downloads.
 * `key` should change whenever the actions do (they're rebuilt every render).
 */
export function usePredictedSprites(actions: (Action | Action[])[], key: string): void {
  const { ui, dex, board, spriteBase } = useApp();
  useEffect(() => {
    if (!actions.length) return;
    return idle(() => {
      const options = ui.rerunRules ? { fixedRules: ui.rerunRules } : {};
      for (const entry of actions) {
        try {
          let draft = ui.draft;
          let prev = board;
          for (const action of Array.isArray(entry) ? entry : [entry]) {
            draft = addAction(draft, action);
            const next = replay(draft, dex, options);
            for (const id of changedMons(prev, next)) preloadMon(dex, spriteBase, id);
            prev = next;
          }
        } catch {
          // A prediction is only a hint; never let it break the UI.
        }
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ui.draft, ui.rerunRules, board, dex, spriteBase]);
}
