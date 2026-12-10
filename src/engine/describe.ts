/**
 * Human-readable labels for zones, visibility and log steps. Player names are
 * looked up at display time, so renaming a player relabels the whole log.
 */
import { summarizeFilter } from './filters.ts';
import { RULES, type RuleId } from './rules.ts';
import type { Action, Draft, PlayerId, Visibility, Zone } from './types.ts';

export const playerName = (draft: Draft, p: PlayerId | 'host') => (p === 'host' ? 'Host' : draft.names[p] ?? p);

export function zoneLabel(zone: Zone, draft: Draft): string {
  switch (zone.kind) {
    case 'table': return 'Table';
    case 'discard': return 'Discard';
    case 'team': return `${playerName(draft, zone.owner!)}'s team`;
    case 'boosters': return `${playerName(draft, zone.owner!)}'s boosters`;
    case 'custom': return zone.name ?? zone.id;
  }
}

export function visibilityLabel(v: Visibility, draft: Draft): string {
  switch (v.kind) {
    case 'everyone': return 'Everyone';
    case 'only': return `Only ${playerName(draft, v.player)}`;
    case 'everyoneExcept': return `Hidden from ${playerName(draft, v.player)}`;
    case 'faceDown': return 'Face-down';
  }
}

/** One log line, e.g. "Dealt 3 to Table (Everyone) · Gen 1". */
export function describeAction(a: Action, draft: Draft, zones: Zone[]): string {
  const zname = (id: string) => {
    const z = zones.find((x) => x.id === id);
    return z ? zoneLabel(z, draft) : id;
  };
  switch (a.type) {
    case 'setRules':
      return 'Rule: ' + Object.entries(a.rules)
        .map(([k, v]) => `${RULES[k as RuleId]?.logLabel ?? k} → ${v}`)
        .join(', ');
    case 'roll': {
      const s = summarizeFilter(a.filter, true);
      return `Dealt ${a.count} to ${zname(a.zone)} (${visibilityLabel(a.visibility, draft)})${s ? ' · ' + s : ''}`;
    }
    case 'take': return `${playerName(draft, a.player)} took card ${a.card}`;
    case 'cover': return `${playerName(draft, a.by)} covered card ${a.card}`;
    case 'move': return `Moved card ${a.card} to ${zname(a.zone)}`;
    case 'setVisibility': return `Card ${a.card} now visible to: ${visibilityLabel(a.visibility, draft)}`;
    case 'showZone': return `Showed ${zname(a.zone)} to everyone`;
    case 'addZone': return `New zone: ${a.name}`;
    case 'clearZone': return `Cleared ${zname(a.zone)}`;
    case 'show': return `Showed card ${a.card} to everyone (cover stays on)`;
    case 'unmask': return `Unmasked card ${a.card} (cover removed)`;
    case 'discard': return `Discarded card ${a.card}`;
    case 'reroll': return `Rerolled card ${a.card}`;
  }
}
