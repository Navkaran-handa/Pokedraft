/**
 * Layout: header; then controls (left), board (center), log (right).
 * "Focus on cards" hides both side panels. On phones everything stacks:
 * board first, then controls, then the log.
 */
import { useApp } from './app/AppContext.tsx';
import { ActionBar } from './components/ActionBar.tsx';
import { Board } from './components/Board.tsx';
import { Curtain } from './components/Curtain.tsx';
import { DealControls } from './components/DealControls.tsx';
import { FilterPanel } from './components/FilterPanel.tsx';
import { Header } from './components/Header.tsx';
import { LogPanel } from './components/LogPanel.tsx';
import { PlayersPanel, QuickRounds, RulesPanel } from './components/SidePanels.tsx';

export function App() {
  const { ui, dex } = useApp();
  // While a curtain is up, the board behind it is hidden from assistive tech and focus.
  const covered = !!(ui.setup || ui.pass);
  return (
    <>
      <Curtain />
      <div className={`shell${ui.focus ? ' focus' : ''}`} inert={covered} aria-hidden={covered}>
        <Header />
        <div className="app">
          <aside className="side" aria-label="Controls">
            <DealControls />
            <FilterPanel />
            <QuickRounds />
            <RulesPanel />
            <PlayersPanel />
          </aside>
          <main>
            <RerunBanner />
            <Board />
          </main>
          <LogPanel />
        </div>
        <ActionBar />
      </div>
      <datalist id="mon-names">
        {dex.entries.map((m) => <option key={m.id} value={m.name} />)}
      </datalist>
      <datalist id="ability-names">
        {dex.allAbilities().map((a) => <option key={a} value={a} />)}
      </datalist>
    </>
  );
}

function RerunBanner() {
  const { ui, dispatch } = useApp();
  if (!ui.rerunRules) return null;
  return (
    <div className="banner" role="status">
      <b>Rerun preview: every step replayed with the current rules from the start. Change rules to compare.</b>
      <button type="button" onClick={() => dispatch({ type: 'keepRerun' })}>Keep this version</button>
      <button type="button" onClick={() => dispatch({ type: 'endRerun' })}>Back to the real draft</button>
    </div>
  );
}
