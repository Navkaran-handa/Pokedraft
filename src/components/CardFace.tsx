/**
 * One card on the board, as the current viewer is allowed to see it.
 * Clicking selects it (opens the action bar); double-clicking a card on the
 * Table or in Boosters takes it for whoever is drafting now.
 */
import type { MouseEvent } from 'react';
import { useApp } from '../app/AppContext.tsx';
import { playerName, STAT_KEYS, STAT_LABELS, viewCard, visibilityLabel, type Card } from '../engine/index.ts';
import { STAT_COLORS, TYPE_COLORS } from '../ui/colors.ts';
import { Sprite } from './Sprite.tsx';

interface Props {
  card: Card;
  /** 1-based position in its zone; omitted in Discard. */
  position?: number;
  onClick: (e: MouseEvent<HTMLButtonElement>, card: Card) => void;
}

export function CardFace({ card, position, onClick }: Props) {
  const { ui, dex, spriteBase } = useApp();
  const view = viewCard(card, ui.viewer, dex, ui.draft.seed);
  const selected = ui.selected === card.id;
  const pos = position !== undefined && <span className="pos" aria-hidden="true">{position}</span>;
  const where = position !== undefined ? `Position ${position}: ` : '';

  if (view.hidden) {
    return (
      <button
        type="button"
        className={`card back${selected ? ' on' : ''}`}
        data-card={card.id}
        aria-pressed={selected}
        aria-label={`${where}hidden card`}
        onClick={(e) => onClick(e, card)}
      >
        {pos}
        <span className="back-label">Hidden</span>
      </button>
    );
  }

  const { mon, gender } = view;
  const genderMark = gender === 'M' ? '♂︎' : gender === 'F' ? '♀︎' : '';
  return (
    <button
      type="button"
      className={`card${selected ? ' on' : ''}`}
      data-card={card.id}
      aria-pressed={selected}
      aria-label={`${where}${mon.name}${gender ? (gender === 'M' ? ', male' : ', female') : ''}`}
      onClick={(e) => onClick(e, card)}
    >
      {pos}
      <span className="no">#{mon.num} · Gen {mon.gen} · {mon.region}</span>
      <Sprite base={spriteBase} mon={mon} gender={gender} animate={ui.animateSprites} />
      <span className="nm">
        {mon.name}
        {genderMark && (
          <span className={`gm ${gender}`} title={gender === 'M' ? 'Male' : 'Female'}>{genderMark}</span>
        )}
      </span>
      <span className="tyrow">
        <span className="tys">
          {mon.types.map((t) => (
            <span key={t} className="ty" style={{ background: TYPE_COLORS[t] ?? '#888' }}>{t}</span>
          ))}
        </span>
        <span className="bst">BST {mon.stats.bst}</span>
      </span>
      <span className="ab">{mon.abilities.join(' / ')}</span>
      <span className="bars">
        {STAT_KEYS.map((k, j) => (
          <span key={k} className="br">
            <span>{STAT_LABELS[k]}</span>
            <i><b style={{ width: `${Math.min(100, mon.stats[k] / 2.55)}%`, background: STAT_COLORS[j] }} /></i>
            <em>{mon.stats[k]}</em>
          </span>
        ))}
      </span>
      {view.coveredWith && (
        <span className="tag cov">
          Covered with {view.coveredWith.mon.name} by {playerName(ui.draft, view.coveredWith.by)}
        </span>
      )}
      {view.visibility && <span className="tag">{visibilityLabel(view.visibility, ui.draft)}</span>}
    </button>
  );
}
