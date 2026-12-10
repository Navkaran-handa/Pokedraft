/**
 * Right panel: the draft log with Rewind on every step, notes under steps,
 * rule changes highlighted, plus Undo, Rerun, Reset and New draft.
 *
 * Reset and New draft need a second tap within 2.5 s. The button returns to
 * its normal label after confirming, after the timeout, or when the other
 * button is tapped.
 */
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app/AppContext.tsx';
import { describeAction } from '../engine/index.ts';

type Confirm = 'reset' | 'new' | null;
const CONFIRM_MS = 2500;

export function LogPanel() {
  const { ui, dispatch, board, rules } = useApp();
  const [confirm, setConfirm] = useState<Confirm>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const rerun = !!ui.rerunRules;
  const log = ui.draft.log;

  useEffect(() => () => clearTimeout(timer.current), []);

  const tap = (which: Exclude<Confirm, null>) => {
    clearTimeout(timer.current);
    if (confirm !== which) {
      setConfirm(which);
      timer.current = setTimeout(() => setConfirm(null), CONFIRM_MS);
      return;
    }
    setConfirm(null);
    dispatch({ type: 'openSetup', newSeed: which === 'new' });
  };

  return (
    <aside className="log" aria-label="Draft log">
      <h2>Draft log</h2>
      <div className="row">
        <button type="button" className="ghost" disabled={rerun || !log.length} onClick={() => dispatch({ type: 'undo' })}>
          Undo
        </button>
        <button
          type="button"
          className="ghost"
          disabled={rerun || !log.length}
          onClick={() => dispatch({ type: 'startRerun', rules })}
        >
          Rerun with current rules
        </button>
      </div>
      <div className="row">
        <button type="button" className={`ghost${confirm === 'reset' ? ' warn' : ''}`} onClick={() => tap('reset')}>
          {confirm === 'reset' ? 'Tap again to confirm' : 'Reset whole draft'}
        </button>
        <button type="button" className={`ghost${confirm === 'new' ? ' warn' : ''}`} onClick={() => tap('new')}>
          {confirm === 'new' ? 'Tap again to confirm' : 'New draft, new seed'}
        </button>
      </div>
      <ol>
        {log.length === 0 && <li className="none">Nothing yet. Roll something.</li>}
        {log.map((a, i) => (
          <li key={i} className={a.type === 'setRules' ? 'rule' : ''}>
            <span className="step">{i + 1}</span>
            <span>
              {describeAction(a, ui.draft, board.zones)}
              {board.notes[i] && <span className="n">{board.notes[i]}</span>}
            </span>
            <button
              type="button"
              disabled={rerun}
              title="Rewind to just after this step"
              aria-label={`Rewind to just after step ${i + 1}`}
              onClick={() => dispatch({ type: 'rewind', step: i })}
            >
              Rewind
            </button>
          </li>
        ))}
      </ol>
    </aside>
  );
}
