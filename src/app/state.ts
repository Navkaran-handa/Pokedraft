/**
 * UI state: the draft (seed, players, log) plus everything about the screen
 * that isn't part of the draft: who's viewing, who's drafting, the selected
 * card, the curtain, the pool filters being edited, and so on.
 *
 * The draft itself only ever changes by appending an engine Action (or by
 * the history tools). The board is always `replay(draft)`.
 */
import {
  addAction, createDraft, freshSeed, keepRerun, MAX_PLAYERS, openFilter, playerIds, renamePlayer,
  rewindTo, undo, type Action, type Draft, type PlayerId, type PoolFilter, type Rules, type Viewer,
  type Visibility,
} from '../engine/index.ts';

export type VisChoice = Visibility['kind'];
export type Theme = 'system' | 'light' | 'dark';

export interface SetupState {
  /** Same seed (reset) or a new one (new draft). */
  seed: number;
  count: number;
  /** Names typed so far for p1…p8, kept when the count changes. */
  names: Record<string, string>;
  /** First launch can't be cancelled; reset/new can. */
  cancellable: boolean;
}

export interface UiState {
  draft: Draft;
  viewer: Viewer;
  picker: PlayerId;
  selected: string | null;
  coverOpen: boolean;
  /** Showing "Pass the screen to …" for this viewer. */
  pass: Viewer | null;
  /** Showing the setup screen. */
  setup: SetupState | null;
  /** "Rerun with current rules" preview: the rules being previewed. */
  rerunRules: Rules | null;
  focus: boolean;
  theme: Theme;
  /** Animated GIF sprites (default) or a still first frame. Independent of the OS reduced-motion setting. */
  animateSprites: boolean;
  /** The pool filters as currently set in the panel. */
  filter: PoolFilter;
  /** The ability box's raw text (filter.ability is set only on an exact match). */
  abilityText: string;
  deal: { count: number; zone: string; vis: VisChoice; who: PlayerId };
}

export type UiEvent =
  | { type: 'act'; actions: Action[] }
  | { type: 'undo' }
  | { type: 'rewind'; step: number }
  | { type: 'select'; card: string | null }
  | { type: 'toggleCover' }
  | { type: 'requestViewer'; viewer: Viewer }
  | { type: 'confirmPass' }
  | { type: 'cancelPass' }
  | { type: 'setPicker'; picker: PlayerId }
  | { type: 'toggleFocus' }
  | { type: 'setTheme'; theme: Theme }
  | { type: 'toggleAnimation' }
  | { type: 'setFilter'; filter: PoolFilter; abilityText?: string }
  | { type: 'setDeal'; deal: Partial<UiState['deal']> }
  | { type: 'rename'; player: PlayerId; name: string }
  | { type: 'startRerun'; rules: Rules }
  | { type: 'setRerunRules'; rules: Rules }
  | { type: 'keepRerun' }
  | { type: 'endRerun' }
  | { type: 'openSetup'; newSeed: boolean }
  | { type: 'setupCount'; count: number }
  | { type: 'setupName'; index: number; name: string }
  | { type: 'startDraft' }
  | { type: 'cancelSetup' };

export function initialUi(saved?: Partial<UiState>): UiState {
  const draft = saved?.draft ?? createDraft({ playerCount: 3 });
  const base: UiState = {
    draft,
    viewer: 'host',
    picker: 'p1',
    selected: null,
    coverOpen: false,
    pass: null,
    setup: saved?.draft ? null : { seed: draft.seed, count: 3, names: {}, cancellable: false },
    rerunRules: null,
    focus: false,
    theme: 'system',
    animateSprites: true,
    filter: openFilter(),
    abilityText: '',
    deal: { count: 3, zone: 'table', vis: 'everyone', who: 'p1' },
  };
  if (!saved?.draft) return base;
  const ui = { ...base, ...pickSaved(saved) };
  // Reopening as a player goes through the curtain, so nobody peeks by reloading.
  if (ui.viewer !== 'host') ui.pass = ui.viewer;
  return ui;
}

/** The parts of UI state worth restoring after a reload. */
export function pickSaved(ui: Partial<UiState>): Partial<UiState> {
  const { draft, viewer, picker, focus, theme, animateSprites, filter, abilityText, deal } = ui;
  return Object.fromEntries(
    Object.entries({ draft, viewer, picker, focus, theme, animateSprites, filter, abilityText, deal }).filter(([, v]) => v !== undefined),
  );
}

/** Taking or discarding a card closes its action bar. */
const closesSelection = (a: Action) => a.type === 'take' || a.type === 'discard';

export function uiReducer(s: UiState, e: UiEvent): UiState {
  switch (e.type) {
    case 'act': {
      let draft = s.draft;
      for (const a of e.actions) draft = addAction(draft, a);
      const closed = e.actions.some(closesSelection);
      return { ...s, draft, selected: closed ? null : s.selected, coverOpen: false };
    }
    case 'undo':
      return { ...s, draft: undo(s.draft), selected: null, coverOpen: false };
    case 'rewind':
      return { ...s, draft: rewindTo(s.draft, e.step), selected: null, coverOpen: false };
    case 'select':
      return { ...s, selected: e.card, coverOpen: false };
    case 'toggleCover':
      return { ...s, coverOpen: !s.coverOpen };
    case 'requestViewer':
      return e.viewer === s.viewer ? s : { ...s, pass: e.viewer };
    case 'confirmPass':
      return s.pass ? { ...s, viewer: s.pass, pass: null, selected: null, coverOpen: false } : s;
    case 'cancelPass':
      return { ...s, pass: null };
    case 'setPicker':
      return { ...s, picker: e.picker };
    case 'toggleFocus':
      return { ...s, focus: !s.focus };
    case 'setTheme':
      return { ...s, theme: e.theme };
    case 'toggleAnimation':
      return { ...s, animateSprites: !s.animateSprites };
    case 'setFilter':
      return { ...s, filter: e.filter, abilityText: e.abilityText ?? s.abilityText };
    case 'setDeal':
      return { ...s, deal: { ...s.deal, ...e.deal } };
    case 'rename':
      return { ...s, draft: renamePlayer(s.draft, e.player, e.name) };
    case 'startRerun':
      return { ...s, rerunRules: e.rules, selected: null, coverOpen: false };
    case 'setRerunRules':
      return { ...s, rerunRules: e.rules };
    case 'keepRerun':
      return s.rerunRules ? { ...s, draft: keepRerun(s.draft, s.rerunRules), rerunRules: null } : s;
    case 'endRerun':
      return { ...s, rerunRules: null };
    case 'openSetup':
      return {
        ...s,
        setup: {
          seed: e.newSeed ? freshSeed() : s.draft.seed,
          count: s.draft.playerCount,
          names: { ...s.draft.names },
          cancellable: true,
        },
      };
    case 'setupCount':
      return s.setup ? { ...s, setup: { ...s.setup, count: e.count } } : s;
    case 'setupName':
      return s.setup ? { ...s, setup: { ...s.setup, names: { ...s.setup.names, [`p${e.index + 1}`]: e.name } } } : s;
    case 'startDraft': {
      if (!s.setup) return s;
      const names = Object.fromEntries(
        Object.entries(s.setup.names).filter(([p]) => Number(p.slice(1)) <= MAX_PLAYERS),
      ) as Record<PlayerId, string>;
      const draft = createDraft({ playerCount: s.setup.count, names, seed: s.setup.seed });
      const players = playerIds(draft.playerCount);
      const keep = (p: PlayerId) => (players.includes(p) ? p : 'p1');
      return {
        ...s,
        draft,
        setup: null,
        viewer: 'host',
        pass: null,
        picker: keep(s.picker),
        selected: null,
        coverOpen: false,
        rerunRules: null,
        deal: { ...s.deal, zone: 'table', who: keep(s.deal.who) },
      };
    }
    case 'cancelSetup':
      return s.setup?.cancellable ? { ...s, setup: null } : s;
  }
}
