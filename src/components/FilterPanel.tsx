/**
 * Pool filters. Everything starts fully open. The section header shows a
 * one-line summary of what's active; "Is it in the pool?" sits at the top.
 */
import { useState } from 'react';
import { useApp } from '../app/AppContext.tsx';
import { REGIONS, type Region } from '../data/pokedex.ts';
import {
  BST_MAX, GENERATIONS, SPECIAL_FILTERS, STAGE_FILTERS, STAT_KEYS, STAT_LABELS, summarizeFilter, VARIANT_REGIONS,
  whyNotInPool, type PoolFilter, type SpecialFilter, type StageFilter, type StatKey,
} from '../engine/index.ts';

export function FilterPanel() {
  const { ui, dispatch, dex } = useApp();
  const f = ui.filter;
  const set = (patch: Partial<PoolFilter>) => dispatch({ type: 'setFilter', filter: { ...f, ...patch } });
  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  const num = (v: string, fallback: number) => (v.trim() === '' || Number.isNaN(Number(v)) ? fallback : Number(v));

  return (
    <details open className="section">
      <summary>
        Pool filters <small>{summarizeFilter(f)}</small>
      </summary>
      <div className="inner">
        <WhyChecker />

        <ChipGroup
          label="Generations"
          items={GENERATIONS.map((g) => ({ key: g, label: `Gen ${g}` }))}
          selected={f.gens}
          onChange={(gens) => set({ gens })}
        />
        <ChipGroup
          label="Regions"
          items={REGIONS.map((r) => ({ key: r, label: r }))}
          selected={f.regions}
          onChange={(regions) => set({ regions })}
        />

        <div className="row">
          <label className="blk grow">
            Evolution stage
            <select value={f.stage} onChange={(e) => set({ stage: e.target.value as StageFilter })}>
              {Object.entries(STAGE_FILTERS).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </label>
          <label className="blk grow">
            Type
            <select value={f.type ?? ''} onChange={(e) => set({ type: e.target.value || null })}>
              <option value="">Any</option>
              {dex.allTypes().map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        </div>

        <div className={`forms${f.defaultOnly ? ' def' : ''}`}>
          <div className="sub">Forms</div>
          <Toggle label="Default forms only" checked={f.defaultOnly} onChange={(defaultOnly) => set({ defaultOnly })} />
          <hr />
          <div className="rest">
            <Toggle label="Include Mega and Primal forms" checked={f.megas} disabled={f.defaultOnly} onChange={(megas) => set({ megas })} />
            <Toggle label="Include Gigantamax" checked={f.gmax} disabled={f.defaultOnly} onChange={(gmax) => set({ gmax })} />
            <Toggle label="Include other alternate forms" checked={f.alternate} disabled={f.defaultOnly} onChange={(alternate) => set({ alternate })} />
            <Toggle
              label="Include regional variants"
              checked={f.regionalVariants}
              disabled={f.defaultOnly}
              onChange={(regionalVariants) => set({ regionalVariants })}
            />
            <div className={`chips${f.regionalVariants ? '' : ' dim'}`} role="group" aria-label="Regional variants">
              {VARIANT_REGIONS.map(({ region, label }) => (
                <button
                  key={region}
                  type="button"
                  className={f.variantRegions.includes(region) ? 'on' : ''}
                  aria-pressed={f.variantRegions.includes(region)}
                  disabled={f.defaultOnly || !f.regionalVariants}
                  onClick={() => set({ variantRegions: toggle<Region>(f.variantRegions, region) })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <details className="opt">
          <summary>
            Special Pokémon <small>{f.special.length} of {SPECIAL_FILTERS.length}</small>
          </summary>
          <div className="spec">
            {SPECIAL_FILTERS.map((s) => (
              <label key={s.id}>
                <input
                  type="checkbox"
                  checked={f.special.includes(s.id)}
                  onChange={() => set({ special: toggle<SpecialFilter>(f.special, s.id) })}
                />{' '}
                {s.label}
              </label>
            ))}
          </div>
        </details>

        <label className="blk">
          Has ability
          <input
            list="ability-names"
            value={ui.abilityText}
            placeholder="Any ability (type to search)"
            onChange={(e) => {
              const text = e.target.value;
              const exact = dex.allAbilities().find((a) => a.toLowerCase() === text.trim().toLowerCase()) ?? null;
              dispatch({ type: 'setFilter', filter: { ...f, ability: exact }, abilityText: text });
            }}
          />
        </label>

        <fieldset className={`opt${f.stat.on ? '' : ' off'}`}>
          <legend>
            <label>
              <input type="checkbox" checked={f.stat.on} onChange={(e) => set({ stat: { ...f.stat, on: e.target.checked } })} /> Filter by a stat
            </label>
          </legend>
          <div className="row">
            <label className="blk">
              Stat
              <select
                value={f.stat.stat}
                disabled={!f.stat.on}
                onChange={(e) => set({ stat: { ...f.stat, stat: e.target.value as StatKey | 'any' } })}
              >
                <option value="any">Any one stat</option>
                {STAT_KEYS.map((k) => (
                  <option key={k} value={k}>{STAT_LABELS[k]}</option>
                ))}
              </select>
            </label>
            <label className="blk">
              at least
              <input
                type="number"
                min={0}
                max={255}
                value={f.stat.min}
                disabled={!f.stat.on}
                onChange={(e) => set({ stat: { ...f.stat, min: num(e.target.value, 0) } })}
              />
            </label>
          </div>
        </fieldset>

        <fieldset className={`opt${f.bst.on ? '' : ' off'}`}>
          <legend>
            <label>
              <input type="checkbox" checked={f.bst.on} onChange={(e) => set({ bst: { ...f.bst, on: e.target.checked } })} /> Filter by BST
            </label>
          </legend>
          <div className="row">
            <label className="blk">
              BST from
              <input
                type="number"
                min={0}
                max={BST_MAX}
                value={f.bst.min}
                disabled={!f.bst.on}
                onChange={(e) => set({ bst: { ...f.bst, min: num(e.target.value, 0) } })}
              />
            </label>
            <label className="blk">
              to
              <input
                type="number"
                min={0}
                max={BST_MAX}
                value={f.bst.max}
                disabled={!f.bst.on}
                onChange={(e) => set({ bst: { ...f.bst, max: num(e.target.value, BST_MAX) } })}
              />
            </label>
          </div>
        </fieldset>
      </div>
    </details>
  );
}

function WhyChecker() {
  const { ui, dex, board, rules } = useApp();
  const [q, setQ] = useState('');
  const mon = q.trim() ? dex.findByName(q) : undefined;
  const reasons = mon ? whyNotInPool(mon, ui.filter, rules, board.dealt) : [];
  return (
    <div className="why">
      <label className="blk">
        Is it in the pool?
        <input list="mon-names" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a Pokémon, e.g. Kyogre-Primal" />
      </label>
      <div className="why-out" aria-live="polite">
        {q.trim() && !mon && <span className="note">Keep typing, or pick from the list.</span>}
        {mon && reasons.length === 0 && <span className="yes">{mon.name} is in the pool</span>}
        {mon && reasons.length > 0 && (
          <>
            <span className="nope">{mon.name} is out of the pool</span>
            <ul>
              {reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

function ChipGroup<K extends string | number>({
  label, items, selected, onChange,
}: { label: string; items: { key: K; label: string }[]; selected: K[]; onChange: (next: K[]) => void }) {
  return (
    <div>
      <div className="sub">
        {label}
        <span>
          <button type="button" className="mini" onClick={() => onChange(items.map((i) => i.key))}>All</button>
          <button type="button" className="mini" onClick={() => onChange([])}>None</button>
        </span>
      </div>
      <div className="chips" role="group" aria-label={label}>
        {items.map((i) => {
          const on = selected.includes(i.key);
          return (
            <button
              key={i.key}
              type="button"
              className={on ? 'on' : ''}
              aria-pressed={on}
              onClick={() => onChange(on ? selected.filter((k) => k !== i.key) : [...selected, i.key])}
            >
              {i.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Toggle({
  label, checked, disabled, onChange,
}: { label: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="tog">
      {label}
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
