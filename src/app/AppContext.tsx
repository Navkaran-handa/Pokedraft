/**
 * App-wide context: the loaded Pokédex, the UI state + dispatch, and the
 * board (the draft replayed). Components read everything through useApp().
 *
 * Saving: until Phase 4 brings IndexedDB autosave and draft history, the
 * current draft and panel settings are kept in localStorage so a reload
 * doesn't lose anything.
 */
import { createContext, useContext, useEffect, useMemo, useReducer, type ReactNode } from 'react';
import type { PokedexFile } from '../data/pokedex.ts';
import { Dex, replay, type DraftState, type Rules } from '../engine/index.ts';
import { initialUi, pickSaved, uiReducer, type UiEvent, type UiState } from './state.ts';

const STORAGE_KEY = 'pokedraft:current:v1';

interface AppValue {
  dex: Dex;
  spriteBase: string;
  ui: UiState;
  dispatch: (e: UiEvent) => void;
  /** The board: the real draft, or the rerun preview while one is open. */
  board: DraftState;
  /** Rules in effect for the next action (the previewed ones during a rerun). */
  rules: Rules;
}

const AppContext = createContext<AppValue | null>(null);

export function useApp(): AppValue {
  const v = useContext(AppContext);
  if (!v) throw new Error('useApp() outside <AppProvider>');
  return v;
}

function loadSaved(): Partial<UiState> | undefined {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<UiState>) : undefined;
  } catch {
    return undefined;
  }
}

export function AppProvider({ pokedex, children }: { pokedex: PokedexFile; children: ReactNode }) {
  const dex = useMemo(() => new Dex(pokedex.entries), [pokedex]);
  const [ui, dispatch] = useReducer(uiReducer, undefined, () => {
    const saved = loadSaved();
    // Drop a saved draft that refers to Pokémon this Pokédex doesn't have.
    const ok = saved?.draft?.log.every((a) => !('mon' in a) || !a.mon || dex.has(a.mon)) ?? false;
    return initialUi(ok ? saved : undefined);
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(pickSaved(ui)));
    } catch {
      /* storage full or unavailable: nothing to do */
    }
  }, [ui]);

  // Theme: "system" follows the OS; light/dark pin it.
  useEffect(() => {
    if (ui.theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = ui.theme;
  }, [ui.theme]);

  const real = useMemo(() => replay(ui.draft, dex), [ui.draft, dex]);
  const board = useMemo(
    () => (ui.rerunRules ? replay(ui.draft, dex, { fixedRules: ui.rerunRules }) : real),
    [ui.draft, ui.rerunRules, dex, real],
  );

  const value: AppValue = {
    dex,
    spriteBase: pokedex.spriteBase,
    ui,
    dispatch,
    board,
    rules: ui.rerunRules ?? real.rules,
  };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
