/**
 * Actions for the selected card, in a bar fixed to the bottom of the screen
 * (so opening it never shifts the board under the pointer).
 *
 * Hidden information: the bar only offers "Unmask" / "Change cover…" to
 * viewers who know the card is covered (the Host and the coverer). Anyone
 * fooled by a cover sees exactly what they'd see for an uncovered card.
 */
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app/AppContext.tsx';
import { preloadMon, usePredictedSprites } from '../ui/preload.ts';
import {
  playerName, viewCard, zoneLabel, type Action, type Actor, type Visibility,
} from '../engine/index.ts';

export function ActionBar() {
  const { ui, dispatch, board, dex, spriteBase } = useApp();
  const [coverName, setCoverName] = useState('');
  const [coverError, setCoverError] = useState('');
  const coverInput = useRef<HTMLInputElement>(null);
  const card = ui.selected ? board.cards[ui.selected] : undefined;

  useEffect(() => {
    if (!card) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dispatch({ type: 'select', card: null });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [card, dispatch]);

  useEffect(() => {
    setCoverName('');
    setCoverError('');
    if (ui.coverOpen) coverInput.current?.focus();
  }, [ui.coverOpen, ui.selected]);

  // Fetch the sprites the next Reroll / random Cover would show before they're pressed.
  const coverBy: Actor = ui.viewer === 'host' ? 'host' : ui.viewer;
  const reroll: Action | null = card ? { type: 'reroll', card: card.id, filter: ui.filter } : null;
  const predicted: (Action | Action[])[] =
    card && reroll && !ui.rerunRules
      ? [
          [reroll, reroll, reroll], // the next three rerolls
          { type: 'cover', card: card.id, by: coverBy, filter: ui.filter },
        ]
      : [];
  usePredictedSprites(predicted, predicted.length ? `${card!.id}|${JSON.stringify(ui.filter)}|${coverBy}` : '');
  // Cover by name: start fetching as soon as the typed name matches a mon.
  useEffect(() => {
    const mon = coverName ? dex.findByName(coverName) : undefined;
    if (mon) preloadMon(dex, spriteBase, mon.id);
  }, [coverName, dex, spriteBase]);

  if (!card || ui.rerunRules) return null;

  const view = viewCard(card, ui.viewer, dex, ui.draft.seed);
  const knowsCover = !view.hidden && !!view.coveredWith;
  const by: Actor = ui.viewer === 'host' ? 'host' : ui.viewer;
  const act = (...actions: Action[]) => dispatch({ type: 'act', actions });
  const zone = board.zones.find((z) => z.id === card.zone)!;
  const position = board.order[card.zone].indexOf(card.id) + 1;
  const what = view.hidden ? 'Hidden card' : view.mon.name;
  const visOptions: [string, Visibility][] = [
    ['all', { kind: 'everyone' }],
    ...board.players.flatMap((p): [string, Visibility][] => [
      [`only:${p}`, { kind: 'only', player: p }],
      [`except:${p}`, { kind: 'everyoneExcept', player: p }],
    ]),
    ['none', { kind: 'faceDown' }],
  ];
  const visText = (v: Visibility) =>
    v.kind === 'everyone' ? 'Everyone' : v.kind === 'faceDown' ? 'Face-down'
    : `${v.kind === 'only' ? 'Only' : 'Hidden from'} ${playerName(ui.draft, v.player)}`;

  const coverWithName = () => {
    const mon = dex.findByName(coverName);
    if (!mon) {
      setCoverError('No Pokémon with that name. Pick one from the list.');
      return;
    }
    act({ type: 'cover', card: card.id, by, mon: mon.id });
  };

  return (
    <div className="act" role="region" aria-label="Card actions">
      <div className="row">
        <b className="act-title">
          {what} · {zoneLabel(zone, ui.draft)}
          {zone.kind !== 'discard' && `, position ${position}`} · acting as {playerName(ui.draft, by)}
        </b>
        <button type="button" className="ghost" onClick={() => dispatch({ type: 'select', card: null })}>
          Close
        </button>
      </div>
      <div className="row">
        <button type="button" className="go" onClick={() => act({ type: 'take', card: card.id, player: ui.picker })}>
          Take for {playerName(ui.draft, ui.picker)}
        </button>
        <select
          aria-label="Move to"
          value=""
          onChange={(e) => e.target.value && act({ type: 'move', card: card.id, zone: e.target.value })}
        >
          <option value="">Move to…</option>
          {board.zones.map((z) => (
            <option key={z.id} value={z.id}>{zoneLabel(z, ui.draft)}</option>
          ))}
        </select>
        <select
          aria-label="Visibility"
          value=""
          onChange={(e) => {
            const v = visOptions.find(([k]) => k === e.target.value);
            if (v) act({ type: 'setVisibility', card: card.id, visibility: v[1] });
          }}
        >
          <option value="">Visibility…</option>
          {visOptions.map(([k, v]) => (
            <option key={k} value={k}>{visText(v)}</option>
          ))}
        </select>
        <button type="button" aria-expanded={ui.coverOpen} onClick={() => dispatch({ type: 'toggleCover' })}>
          {knowsCover ? 'Change cover…' : 'Cover…'}
        </button>
        <button type="button" onClick={() => act({ type: 'show', card: card.id })}>Show to everyone</button>
        {knowsCover && (
          <button type="button" onClick={() => act({ type: 'unmask', card: card.id })}>Unmask (remove cover)</button>
        )}
        <button type="button" onClick={() => act({ type: 'reroll', card: card.id, filter: ui.filter })}>Reroll</button>
        <button type="button" onClick={() => act({ type: 'discard', card: card.id })}>Discard</button>
      </div>
      {ui.coverOpen && (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            coverWithName();
          }}
        >
          <input
            ref={coverInput}
            list="mon-names"
            value={coverName}
            onChange={(e) => {
              setCoverName(e.target.value);
              setCoverError('');
            }}
            placeholder="Cover with… (name)"
            aria-label="Cover with Pokémon"
            aria-invalid={!!coverError}
            aria-describedby="cover-error"
          />
          <button type="submit">Cover with this</button>
          <button type="button" onClick={() => act({ type: 'cover', card: card.id, by, filter: ui.filter })}>
            Random from current filters
          </button>
          <span id="cover-error" className="error" role="alert">{coverError}</span>
        </form>
      )}
    </div>
  );
}
