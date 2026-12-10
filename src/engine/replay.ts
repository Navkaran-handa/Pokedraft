/**
 * replay(): the whole draft engine.
 *
 * State is never stored or mutated from outside. It's rebuilt from
 * (seed, log) every time, by running each action in order against a fresh
 * table. One seeded RNG is consumed in log order, so the same draft always
 * replays identically: that's what makes undo, rewind and "rerun with
 * current rules" trivial and safe.
 *
 * Ported from the prototype's replay(); semantics match it step for step.
 * Rules are read at points marked "RULE HOOK" (see rules.ts).
 */
import type { Dex } from './dex.ts';
import type { PoolFilter } from './filters.ts';
import { poolFor } from './pool.ts';
import { mulberry32 } from './rng.ts';
import { applyRuleChange, DEFAULT_RULES, type Rules } from './rules.ts';
import {
  boosterZone, DISCARD, EVERYONE, isDealZone, playerIds, TABLE, teamZone, zoneKind,
  type Action, type Card, type Draft, type DraftState, type MonId, type Visibility, type Zone,
} from './types.ts';

export interface ReplayOptions {
  /**
   * Run every step under these rules, ignoring the log's setRules actions.
   * Used by "Rerun with current rules".
   */
  fixedRules?: Rules;
}

/** The empty table a draft starts from. */
export function initialState(draft: Draft, rules: Rules = DEFAULT_RULES): DraftState {
  const players = playerIds(draft.playerCount);
  const zones: Zone[] = [
    { id: TABLE, kind: 'table' },
    ...players.flatMap((p): Zone[] => [
      { id: teamZone(p), kind: 'team', owner: p },
      { id: boosterZone(p), kind: 'boosters', owner: p },
    ]),
    { id: DISCARD, kind: 'discard' },
  ];
  return {
    players,
    zones,
    order: Object.fromEntries(zones.map((z) => [z.id, []])),
    cards: {},
    rules: { ...rules },
    notes: [],
    dealt: new Set(),
  };
}

export function replay(draft: Draft, dex: Dex, options: ReplayOptions = {}): DraftState {
  const fixed = options.fixedRules;
  const st = initialState(draft, fixed ?? DEFAULT_RULES);
  const rng = mulberry32(draft.seed);
  let cardCount = 0;
  const monName = (id: MonId) => dex.get(id).name;

  /** Draw up to `k` distinct mons. Each draw consumes one RNG value. */
  const draw = (f: PoolFilter, k: number): MonId[] => {
    const p = poolFor(dex, f, st.rules, st.dealt); // RULE HOOK (pool) is inside poolFor
    const out: MonId[] = [];
    for (let j = 0; j < k && p.length; j++) out.push(p.splice(Math.floor(rng() * p.length), 1)[0].id);
    return out;
  };

  const move = (cardId: string, zone: string) => {
    const c = st.cards[cardId];
    st.order[c.zone] = st.order[c.zone].filter((x) => x !== cardId);
    c.zone = zone;
    st.order[zone].push(cardId);
  };
  const clear = (zone: string) => [...st.order[zone]].forEach((id) => move(id, DISCARD));

  draft.log.forEach((a: Action, ix) => {
    st.notes[ix] = '';
    const note = (text: string) => {
      st.notes[ix] = st.notes[ix] ? `${st.notes[ix]}, ${text}` : text;
    };
    const zoneExists = (z: string) => z in st.order;

    // Actions that don't target a card.
    switch (a.type) {
      case 'setRules':
        if (!fixed) st.rules = applyRuleChange(st.rules, a.rules);
        return;

      case 'addZone':
        if (zoneExists(a.id)) return note('zone already exists');
        // Custom zones go just before Discard.
        st.zones.splice(st.zones.length - 1, 0, { id: a.id, kind: 'custom', name: a.name });
        st.order[a.id] = [];
        return;

      case 'showZone':
        if (!zoneExists(a.zone)) return note('zone no longer exists');
        st.order[a.zone].forEach((id) => (st.cards[id].visibility = EVERYONE));
        return;

      case 'clearZone':
        if (!zoneExists(a.zone)) return note('zone no longer exists');
        // Teams are never cleared: only the table, boosters and custom zones.
        if (zoneKind(a.zone) === 'team') return note("teams can't be cleared");
        clear(a.zone);
        return;

      case 'roll': {
        if (!zoneExists(a.zone)) return note('zone no longer exists');
        // RULE HOOK (deal): newDeal. Never touches teams (deal zones are table + boosters).
        if (st.rules.newDeal === 'replace' && isDealZone(a.zone)) clear(a.zone);
        const got = draw(a.filter, a.count);
        for (const mon of got) {
          const id = `c${++cardCount}`;
          st.cards[id] = {
            id, mon, zone: a.zone, visibility: a.visibility, cover: null,
            filter: a.filter, rerolls: 0, keptCoverGender: false,
          };
          st.order[a.zone].push(id);
          st.dealt.add(mon);
        }
        if (got.length < a.count) note(`only ${got.length} matched`);
        return;
      }
    }

    // Actions on one card.
    const c: Card | undefined = st.cards[a.card];
    if (!c) return note('card no longer exists');

    switch (a.type) {
      case 'move':
        if (!zoneExists(a.zone)) return note('zone no longer exists');
        move(c.id, a.zone);
        return;

      case 'setVisibility':
        c.visibility = a.visibility;
        return;

      case 'show':
        c.visibility = EVERYONE; // the cover stays on
        return;

      case 'unmask':
        c.cover = null;
        c.visibility = EVERYONE;
        return;

      case 'discard':
        move(c.id, DISCARD);
        return;

      case 'reroll': {
        // The filters at the time of the reroll, not the ones the card was dealt with.
        if (a.filter) c.filter = a.filter;
        const [mon] = draw(c.filter, 1);
        if (mon === undefined) return note('pool empty');
        c.mon = mon;
        c.rerolls++;
        st.dealt.add(mon);
        return;
      }

      case 'cover': {
        let mon: MonId | undefined = a.mon;
        if (mon !== undefined && !dex.has(mon)) return note('unknown Pokémon');
        if (mon === undefined) mon = draw(a.filter ?? c.filter, 1)[0];
        if (mon === undefined) return note('pool empty');
        c.cover = { mon, by: a.by };
        st.dealt.add(mon);
        return;
      }

      case 'take': {
        const team = teamZone(a.player);
        if (!zoneExists(team)) return note('no such player');
        const from = c.zone;
        const pos = st.order[from].indexOf(c.id);
        const r = st.rules;

        // RULE HOOK (take): coverTake decides what a covered card gives.
        let got: MonId | null = c.mon;
        if (c.cover) {
          if (r.coverTake === 'cover') got = c.cover.mon;
          if (r.coverTake === 'nothing') got = null;
          note(
            r.coverTake === 'cover' ? `took the lie: ${monName(c.cover.mon)}`
            : r.coverTake === 'under' ? `got the real ${monName(c.mon)}`
            : 'burned, got nothing',
          );
          if (got === c.cover.mon) c.keptCoverGender = true;
        }

        // RULE HOOK (take): takeVis decides who sees the pick.
        const vis: Visibility = r.takeVis === 'reveal' ? EVERYONE : { kind: 'only', player: a.player };

        c.cover = null;
        if (got === null) {
          move(c.id, DISCARD);
        } else {
          c.mon = got;
          c.visibility = vis;
          move(c.id, team);
        }

        // RULE HOOK (take): pair. A pick from the table brings the picker's
        // booster in the same position along with it.
        const boosters = boosterZone(a.player);
        if (r.pair === 'position' && from === TABLE && st.order[boosters][pos]) {
          const b = st.cards[st.order[boosters][pos]];
          b.visibility = vis;
          move(b.id, team);
          note(`paired with ${monName(b.mon)}`);
        }

        // RULE HOOK (take): leftovers. Only table picks clear the table; when
        // boosters are paired, the picker's unpaired boosters go too.
        if (r.leftovers === 'discard' && from === TABLE) {
          clear(TABLE);
          if (r.pair === 'position') clear(boosters);
        }
        return;
      }
    }
  });

  return st;
}
