/**
 * The center of the screen: Table first, then each player's Team (and
 * Boosters when they have any), custom zones, a collapsed Discard, Add zone.
 */
import { useState, type MouseEvent } from 'react';
import { useApp } from '../app/AppContext.tsx';
import { boosterZone, DISCARD, TABLE, teamZone, zoneLabel, type Card, type Zone } from '../engine/index.ts';
import { CardFace } from './CardFace.tsx';

export function Board() {
  const { ui, dispatch, board } = useApp();
  const [zoneName, setZoneName] = useState('');
  const rerun = !!ui.rerunRules;

  /**
   * Single click selects (the action bar is fixed at the bottom, so nothing
   * moves under the pointer); the second click of a double-click on the
   * Table or Boosters takes the card for whoever is drafting now.
   */
  const onCardClick = (e: MouseEvent<HTMLButtonElement>, card: Card) => {
    if (rerun) return;
    if (e.detail === 2) {
      if (card.zone === TABLE || card.zone.startsWith('boost-')) {
        dispatch({ type: 'act', actions: [{ type: 'take', card: card.id, player: ui.picker }] });
      }
      return;
    }
    if (e.detail > 2) return;
    dispatch({ type: 'select', card: ui.selected === card.id ? null : card.id });
  };

  const zoneById = Object.fromEntries(board.zones.map((z) => [z.id, z]));
  const custom = board.zones.filter((z) => z.kind === 'custom');

  const addZone = () => {
    const name = zoneName.trim();
    if (!name) return;
    dispatch({ type: 'act', actions: [{ type: 'addZone', id: 'z' + Date.now().toString(36), name }] });
    setZoneName('');
  };

  const discard = board.order[DISCARD];
  return (
    <div className="board">
      <ZoneSection zone={zoneById[TABLE]} className="table" onCardClick={onCardClick} />
      <div className="players">
        {board.players.map((p) => (
          <div key={p} className="player-col">
            <ZoneSection zone={zoneById[teamZone(p)]} onCardClick={onCardClick} />
            {board.order[boosterZone(p)].length > 0 && (
              <ZoneSection zone={zoneById[boosterZone(p)]} className="boosters" onCardClick={onCardClick} />
            )}
          </div>
        ))}
      </div>
      {custom.map((z) => (
        <ZoneSection key={z.id} zone={z} onCardClick={onCardClick} />
      ))}
      <details className="zone discard">
        <summary>Discard ({discard.length})</summary>
        <div className="cards">
          {discard.map((id) => (
            <CardFace key={id} card={board.cards[id]} onClick={onCardClick} />
          ))}
        </div>
      </details>
      <form
        className="row add-zone"
        onSubmit={(e) => {
          e.preventDefault();
          addZone();
        }}
      >
        <input
          value={zoneName}
          onChange={(e) => setZoneName(e.target.value)}
          placeholder="New zone name"
          aria-label="New zone name"
          maxLength={30}
        />
        <button type="submit" className="ghost" disabled={rerun}>Add zone</button>
      </form>
    </div>
  );
}

function ZoneSection({
  zone, className = '', onCardClick,
}: { zone: Zone; className?: string; onCardClick: (e: MouseEvent<HTMLButtonElement>, card: Card) => void }) {
  const { ui, dispatch, board } = useApp();
  const ids = board.order[zone.id];
  const label = zoneLabel(zone, ui.draft);
  // One Clear button per zone, never on Teams, and not during a rerun preview.
  const clearable = zone.kind !== 'team' && ids.length > 0 && !ui.rerunRules;
  return (
    <section className={`zone ${className}`} aria-label={label}>
      <div className="zh">
        <h2>{label}</h2>
        <span>
          {ids.length} card{ids.length === 1 ? '' : 's'}
          {clearable && (
            <button
              type="button"
              className="ghost small"
              onClick={() => dispatch({ type: 'act', actions: [{ type: 'clearZone', zone: zone.id }] })}
            >
              Clear
            </button>
          )}
        </span>
      </div>
      <div className="cards">
        {ids.length ? (
          ids.map((id, k) => <CardFace key={id} card={board.cards[id]} position={k + 1} onClick={onCardClick} />)
        ) : (
          <span className="empty">Empty</span>
        )}
      </div>
    </section>
  );
}
