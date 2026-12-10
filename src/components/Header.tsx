/** Top bar: app name, "Viewing as", "Drafting now", seed, focus and theme toggles. */
import { useApp } from '../app/AppContext.tsx';
import type { Theme } from '../app/state.ts';
import { useEffect, useState } from 'react';
import { playerName, type PlayerId, type Viewer } from '../engine/index.ts';

const THEMES: { id: Theme; label: string }[] = [
  { id: 'system', label: 'Theme: auto' },
  { id: 'light', label: 'Theme: light' },
  { id: 'dark', label: 'Theme: dark' },
];

export function Header() {
  const { ui, dispatch, board } = useApp();
  const viewers: Viewer[] = ['host', ...board.players];
  const nextTheme = THEMES[(THEMES.findIndex((t) => t.id === ui.theme) + 1) % THEMES.length];
  // A single click only shows a hint; a double-click (or Enter/Space from the keyboard) switches.
  const [hint, setHint] = useState<Viewer | null>(null);
  useEffect(() => {
    if (!hint) return;
    const t = setTimeout(() => setHint(null), 1800);
    return () => clearTimeout(t);
  }, [hint]);
  const onViewerClick = (e: React.MouseEvent, v: Viewer) => {
    if (v === ui.viewer) return;
    // detail: 0 = keyboard activation, 2 = second click of a double-click.
    if (e.detail === 0 || e.detail === 2) {
      setHint(null);
      dispatch({ type: 'setViewer', viewer: v });
    } else if (e.detail === 1) setHint(v);
  };

  return (
    <header className="top">
      <h1>PokéDraft</h1>
      <div className="hgroup">
        <span id="viewing-as">Viewing as</span>
        <div className="seg" role="group" aria-labelledby="viewing-as">
          {viewers.map((v) => (
            <button
              key={v}
              type="button"
              className={ui.viewer === v ? 'on' : ''}
              aria-pressed={ui.viewer === v}
              title={ui.viewer === v ? undefined : 'Double-click to switch'}
              onClick={(e) => onViewerClick(e, v)}
            >
              {playerName(ui.draft, v)}
            </button>
          ))}
        </div>
        <span className="vhint" role="status">{hint ? `Double-click ${playerName(ui.draft, hint)} to switch` : ''}</span>
      </div>
      <label className="hgroup">
        Drafting now
        <select value={ui.picker} onChange={(e) => dispatch({ type: 'setPicker', picker: e.target.value as PlayerId })}>
          {board.players.map((p) => (
            <option key={p} value={p}>{playerName(ui.draft, p)}</option>
          ))}
        </select>
      </label>
      <span className="seed">Seed {ui.draft.seed}</span>
      <button type="button" className="hbtn" aria-pressed={ui.focus} onClick={() => dispatch({ type: 'toggleFocus' })}>
        {ui.focus ? 'Show controls' : 'Focus on cards'}
      </button>
      <button
        type="button"
        className="hbtn"
        aria-pressed={!ui.animateSprites}
        onClick={() => dispatch({ type: 'toggleAnimation' })}
      >
        {ui.animateSprites ? 'Still sprites' : 'Animate sprites'}
      </button>
      <button
        type="button"
        className="hbtn"
        title={`Switch to ${nextTheme.label.toLowerCase()}`}
        onClick={() => dispatch({ type: 'setTheme', theme: nextTheme.id })}
      >
        {THEMES.find((t) => t.id === ui.theme)!.label}
      </button>
    </header>
  );
}
