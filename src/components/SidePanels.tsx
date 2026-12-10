/** Left panel sections below the filters: Quick rounds, Rules, Players. */
import { useState } from 'react';
import { useApp } from '../app/AppContext.tsx';
import {
  basePlusBoosterRound, GENERATIONS, playerName, RULE_IDS, RULES, showToPicker, singleGenRound, STAT_KEYS,
  STAT_LABELS, statRound, STAT_ROUND_MIN, twoTruthsRound, type Action, type RuleId, type Rules, type StatKey,
} from '../engine/index.ts';
import { revealTable } from '../ui/reveal.ts';

export function QuickRounds() {
  const { ui, dispatch } = useApp();
  const [gen, setGen] = useState(1);
  const [stat, setStat] = useState<StatKey | 'any'>('hp');
  const deal = (actions: Action[]) => {
    dispatch({ type: 'act', actions });
    revealTable();
  };
  const off = !!ui.rerunRules;
  return (
    <details open className="section">
      <summary>Quick rounds</summary>
      <div className="inner">
        <div className="preset">
          <span><b>Single-gen round</b><small>3 face-up from one gen</small></span>
          <span className="row">
            <select aria-label="Generation" value={gen} onChange={(e) => setGen(Number(e.target.value))}>
              {GENERATIONS.map((g) => <option key={g} value={g}>Gen {g}</option>)}
            </select>
            <button type="button" className="ghost" disabled={off} onClick={() => deal(singleGenRound(ui.filter, gen))}>Deal</button>
          </span>
        </div>
        <div className="preset">
          <span><b>Stat round</b><small>3 face-up with a {STAT_ROUND_MIN}+ stat</small></span>
          <span className="row">
            <select aria-label="Stat" value={stat} onChange={(e) => setStat(e.target.value as StatKey | 'any')}>
              {STAT_KEYS.map((k) => <option key={k} value={k}>{STAT_LABELS[k]}</option>)}
              <option value="any">Any one stat</option>
            </select>
            <button type="button" className="ghost" disabled={off} onClick={() => deal(statRound(ui.filter, stat))}>Deal</button>
          </span>
        </div>
        <div className="preset">
          <span>
            <b>Two truths and a lie</b>
            <small>3 hidden from the picker. Switch to the liar, cover one, then show</small>
          </span>
          <span className="row">
            <button type="button" className="ghost" disabled={off} onClick={() => deal(twoTruthsRound(ui.filter, ui.picker))}>Deal</button>
            <button type="button" className="ghost" disabled={off} onClick={() => deal(showToPicker())}>Show to picker</button>
          </span>
        </div>
        <div className="preset">
          <span><b>Base + booster</b><small>3 public bases, 3 boosters only the picker sees</small></span>
          <button type="button" className="ghost" disabled={off} onClick={() => deal(basePlusBoosterRound(ui.filter, ui.picker))}>Deal</button>
        </div>
      </div>
    </details>
  );
}

export function RulesPanel() {
  const { ui, dispatch, rules } = useApp();
  const change = (id: RuleId, value: string) => {
    if (ui.rerunRules) dispatch({ type: 'setRerunRules', rules: { ...ui.rerunRules, [id]: value } as Rules });
    else dispatch({ type: 'act', actions: [{ type: 'setRules', rules: { [id]: value } as Partial<Rules> }] });
  };
  return (
    <details className="section">
      <summary>Rules</summary>
      <div className="inner">
        <p className="note">
          Rules and pool filters apply from the next action, rerolls and covers included. Earlier steps keep the rules
          they were made under. Clearing the table never touches anyone's team.
        </p>
        {RULE_IDS.map((id) => (
          <label key={id} className="blk">
            {RULES[id].label}
            <select value={rules[id]} onChange={(e) => change(id, e.target.value)}>
              {RULES[id].options.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </details>
  );
}

export function PlayersPanel() {
  const { ui, dispatch, board } = useApp();
  return (
    <details className="section">
      <summary>Players</summary>
      <div className="inner">
        <div className="row players-names">
          {board.players.map((p, k) => (
            <label key={`${p}:${ui.draft.names[p]}`} className="blk">
              Player {k + 1}
              <input
                defaultValue={playerName(ui.draft, p)}
                maxLength={20}
                onBlur={(e) => dispatch({ type: 'rename', player: p, name: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              />
            </label>
          ))}
        </div>
        <p className="note">
          Rename anyone at any time. Names only change labels, never the draft. To change how many players there are,
          reset the draft.
        </p>
      </div>
    </details>
  );
}
