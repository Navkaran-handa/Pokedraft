/**
 * Draft rules registry.
 *
 * Rules are data: every rule is a setting with a fixed list of options, and
 * changes are stored in the draft log as `setRules` actions. A change applies
 * from the next action onward; earlier steps keep the rules they ran under.
 *
 * ADDING A RULE
 *   1. Add an entry to RULES below (id, label, options, default, hook).
 *   2. In replay.ts, find the hook named in `hook` (search "RULE HOOK") and
 *      read `rules.<yourId>` there. That's it: the UI lists rules from this
 *      registry, and old drafts get your default automatically.
 */

export interface RuleOption<V extends string = string> {
  value: V;
  /** Shown in the Rules panel. */
  label: string;
}

export interface RuleDef<V extends string = string> {
  /** Shown in the Rules panel. */
  label: string;
  /** Short name used in the draft log ("Rule: leftovers → stay"). */
  logLabel: string;
  options: readonly RuleOption<V>[];
  default: V;
  /** Where replay() consults this rule (see "RULE HOOK" comments there). */
  hook: 'deal' | 'pool' | 'take';
}

const rule = <V extends string>(def: RuleDef<V>) => def;

export const RULES = {
  coverTake: rule({
    label: 'Taking a covered card gives',
    logLabel: 'covered pick gives',
    options: [
      { value: 'cover', label: 'The cover (the lie)' },
      { value: 'under', label: 'The real mon underneath' },
      { value: 'nothing', label: 'Nothing, card is burned' },
    ],
    default: 'cover',
    hook: 'take',
  }),
  leftovers: rule({
    label: 'After a pick, the rest of the table',
    logLabel: 'leftovers',
    options: [
      { value: 'discard', label: 'Goes to discard' },
      { value: 'stay', label: 'Stays for the next picker' },
    ],
    default: 'discard',
    hook: 'take',
  }),
  newDeal: rule({
    label: 'A new deal into the table or boosters',
    logLabel: 'new deal',
    options: [
      { value: 'replace', label: 'Clears what was there (to discard)' },
      { value: 'add', label: 'Adds to what was there' },
    ],
    default: 'replace',
    hook: 'deal',
  }),
  dupes: rule({
    label: 'Duplicates',
    logLabel: 'duplicates',
    options: [
      { value: 'block', label: 'Never deal a mon twice' },
      { value: 'allow', label: 'Allowed' },
    ],
    default: 'block',
    hook: 'pool',
  }),
  takeVis: rule({
    label: 'Picks land',
    logLabel: 'picks land',
    options: [
      { value: 'reveal', label: 'Face-up for everyone' },
      { value: 'private', label: "Hidden in the picker's team" },
    ],
    default: 'reveal',
    hook: 'take',
  }),
  pair: rule({
    label: 'Boosters',
    logLabel: 'boosters',
    options: [
      { value: 'off', label: 'Not paired' },
      { value: 'position', label: 'Paired by position with the pick' },
    ],
    default: 'off',
    hook: 'take',
  }),
} as const;

export type RuleId = keyof typeof RULES;

/** The current value of every rule. */
export type Rules = {
  [K in RuleId]: (typeof RULES)[K]['options'][number]['value'];
};

export const RULE_IDS = Object.keys(RULES) as RuleId[];

export const DEFAULT_RULES: Rules = Object.fromEntries(
  RULE_IDS.map((id) => [id, RULES[id].default]),
) as Rules;

/** Apply a partial rule change, ignoring unknown ids and invalid values. */
export function applyRuleChange(rules: Rules, change: Partial<Record<string, string>>): Rules {
  const next = { ...rules } as Record<string, string>;
  for (const [id, value] of Object.entries(change)) {
    const def = (RULES as Record<string, RuleDef>)[id];
    if (def && value !== undefined && def.options.some((o) => o.value === value)) next[id] = value;
  }
  return next as Rules;
}
