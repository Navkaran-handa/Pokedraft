/** Always-visible deal controls: count, destination, visibility, Roll, live pool size. */
import { useApp } from '../app/AppContext.tsx';
import type { VisChoice } from '../app/state.ts';
import { revealTable } from '../ui/reveal.ts';
import { usePredictedSprites } from '../ui/preload.ts';
import { playerName, poolSize, zoneLabel, type Action, type PlayerId, type Visibility } from '../engine/index.ts';

export const MAX_DEAL = 12;

export function DealControls() {
  const { ui, dispatch, board, dex, rules } = useApp();
  const { deal } = ui;
  const zoneId = board.order[deal.zone] ? deal.zone : 'table';
  const needsPlayer = deal.vis === 'only' || deal.vis === 'everyoneExcept';
  const count = poolSize(dex, ui.filter, rules, board.dealt);

  const visibility: Visibility =
    deal.vis === 'only' || deal.vis === 'everyoneExcept' ? { kind: deal.vis, player: deal.who } : { kind: deal.vis };
  const n = Math.max(1, Math.min(MAX_DEAL, Math.round(deal.count) || 1));
  const rollAction: Action = { type: 'roll', filter: ui.filter, count: n, zone: zoneId, visibility };
  // The next Roll's result is already fixed by the seed: fetch its sprites now.
  usePredictedSprites([rollAction], JSON.stringify(rollAction));

  const roll = () => {
    dispatch({ type: 'act', actions: [rollAction] });
    revealTable();
  };

  return (
    <div className="deal">
      <div className="row">
        <label className="blk">
          Deal
          <input
            type="number"
            min={1}
            max={MAX_DEAL}
            value={deal.count}
            onChange={(e) => dispatch({ type: 'setDeal', deal: { count: Number(e.target.value) } })}
          />
        </label>
        <label className="blk grow">
          into
          <select value={zoneId} onChange={(e) => dispatch({ type: 'setDeal', deal: { zone: e.target.value } })}>
            {board.zones.map((z) => (
              <option key={z.id} value={z.id}>{zoneLabel(z, ui.draft)}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="row">
        <label className="blk grow">
          Visible to
          <select value={deal.vis} onChange={(e) => dispatch({ type: 'setDeal', deal: { vis: e.target.value as VisChoice } })}>
            <option value="everyone">Everyone</option>
            <option value="only">Only…</option>
            <option value="everyoneExcept">Everyone except…</option>
            <option value="faceDown">Face-down</option>
          </select>
        </label>
        <label className="blk grow">
          player
          <select
            value={deal.who}
            disabled={!needsPlayer}
            onChange={(e) => dispatch({ type: 'setDeal', deal: { who: e.target.value as PlayerId } })}
          >
            {board.players.map((p) => (
              <option key={p} value={p}>{playerName(ui.draft, p)}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="row">
        <button type="button" className="go" onClick={roll} disabled={!!ui.rerunRules}>Roll</button>
        <span className="pool" aria-live="polite">{count} mon{count === 1 ? '' : 's'} match</span>
      </div>
    </div>
  );
}
