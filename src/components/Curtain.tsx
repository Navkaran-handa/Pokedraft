/**
 * Full-screen setup overlay: how many players and their names (first launch,
 * reset, new draft). (Switching "Viewing as" used to show a full-screen
 * "pass the screen" curtain too; it's now a double-click in the header.)
 */
import { useApp } from '../app/AppContext.tsx';
import { MAX_PLAYERS, MIN_PLAYERS } from '../engine/index.ts';

export function Curtain() {
  const { ui } = useApp();
  if (ui.setup) return <Setup />;
  return null;
}

function Setup() {
  const { ui, dispatch } = useApp();
  const setup = ui.setup!;
  const counts = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => i + MIN_PLAYERS);
  return (
    <div className="curtain" role="dialog" aria-modal="true" aria-labelledby="setup-title">
      <form
        className="setup"
        onSubmit={(e) => {
          e.preventDefault();
          dispatch({ type: 'startDraft' });
        }}
      >
        <h2 id="setup-title">Who's playing?</h2>
        <p>Pick how many players, then name them. You can rename them later too.</p>
        <div className="row center" role="group" aria-label="Number of players">
          {counts.map((n) => (
            <button
              key={n}
              type="button"
              className={`cnt${setup.count === n ? ' on' : ''}`}
              aria-pressed={setup.count === n}
              onClick={() => dispatch({ type: 'setupCount', count: n })}
            >
              {n}
            </button>
          ))}
        </div>
        {Array.from({ length: setup.count }, (_, k) => (
          <input
            key={k}
            aria-label={`Player ${k + 1} name`}
            value={setup.names[`p${k + 1}`] ?? ''}
            placeholder={`Player ${k + 1}`}
            maxLength={20}
            onChange={(e) => dispatch({ type: 'setupName', index: k, name: e.target.value })}
          />
        ))}
        <button type="submit" className="big" autoFocus>Start draft</button>
        {setup.cancellable && (
          <button type="button" className="link" onClick={() => dispatch({ type: 'cancelSetup' })}>
            Back to the current draft
          </button>
        )}
      </form>
    </div>
  );
}

