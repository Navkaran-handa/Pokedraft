/**
 * Parity with the playtested prototype.
 *
 * Loads the prototype's own engine code straight out of
 * prototype/pokedraft-prototype.html (its match, genderOf and replay
 * functions, unmodified), runs it and our engine on the same random drafts,
 * and checks they produce identical tables: same mons in the same zones and
 * positions, same visibility, covers, rerolls, notes, rules and genders.
 *
 * Both engines use the prototype's dataset here, so pool order and therefore
 * every random draw line up exactly.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REGIONS, type PokedexEntry, type Special } from '../../data/pokedex.ts';
import {
  createDraft, Dex, DEFAULT_FILTER, genderOf, mulberry32, replay, RULE_IDS, RULES, STAT_KEYS,
  type Action, type Card, type PlayerId, type PoolFilter, type Visibility,
} from '../index.ts';

// ---------------------------------------------------------------------------
// Load the prototype engine
// ---------------------------------------------------------------------------
const html = readFileSync(new URL('../../../prototype/pokedraft-prototype.html', import.meta.url), 'utf8');
const lines = html.split('\n');
const dexLine = lines.find((l) => l.startsWith('const DEXD = '))!;
const DEXD = JSON.parse(dexLine.slice('const DEXD = '.length).replace(/;\s*$/, '')) as {
  ab: string[];
  m: (string | number | number[])[][];
};
const start = lines.findIndex((l) => l.startsWith('const STATS='));
const end = lines.findIndex((l) => l.startsWith('const sees='));
// eslint-disable-next-line @typescript-eslint/no-implied-eval
const loadPrototype = new Function(
  'DEXD',
  'document',
  lines.slice(start, end).join('\n') + '\nreturn { replay, genderOf, setCount, S };',
) as (dexd: typeof DEXD, document: unknown) => {
  replay: (log: unknown[]) => ProtoState;
  genderOf: (mi: number, key: string) => string;
  setCount: (n: number) => void;
  S: { seed: number };
};

interface ProtoCard { id: string; mon: number; zone: string; vis: { m: string; w?: string }; cover: { mon: number; by: string } | null; rr: number; ck?: number }
interface ProtoState {
  zones: { id: string }[];
  order: Record<string, string[]>;
  cards: Record<string, ProtoCard>;
  rules: Record<string, string>;
  notes: (string | undefined)[];
  dealt: Set<number>;
}

// ---------------------------------------------------------------------------
// The prototype's dataset as a Dex (ids "m<index>", same order)
// ---------------------------------------------------------------------------
const STAGES = ['single', 'basic', 'middle', 'final'] as const;
const KINDS = ['default', 'mega', 'gmax', 'regional', 'alternate'] as const;
const SPECIAL_BITS: [number, Special][] = [[1, 'subLegendary'], [2, 'legendary'], [4, 'mythical'], [8, 'paradox'], [16, 'ultraBeast']];
const entries: PokedexEntry[] = DEXD.m.map((r, i) => {
  const st = r.slice(4, 10) as number[];
  const gf = r[14] as number;
  return {
    id: `m${i}`, name: r[0] as string, baseSpecies: r[0] as string, num: r[1] as number, gen: r[2] as number,
    region: REGIONS[r[12] as number], types: (r[3] as string).split('/'),
    stats: { hp: st[0], atk: st[1], def: st[2], spa: st[3], spd: st[4], spe: st[5], bst: st.reduce((a, b) => a + b, 0) },
    abilities: (r[15] as number[]).map((a) => DEXD.ab[a]),
    stage: STAGES[r[10] as number], formKind: KINDS[r[11] as number],
    special: SPECIAL_BITS.filter(([b]) => (r[13] as number) & b).map(([, s]) => s),
    genderRate: gf < 0 ? -1 : gf * 8,
    sprites: { front: '', animated: false },
  };
});
const dex = new Dex(entries);
const idx = (id: string) => Number(id.slice(1));

// ---------------------------------------------------------------------------
// Converting our actions to the prototype's format
// ---------------------------------------------------------------------------
const SPECIAL_MASK: Record<string, number> = { regular: 32, subLegendary: 1, legendary: 2, mythical: 4, paradox: 8, ultraBeast: 16 };
const toProtoFilter = (f: PoolFilter) => ({
  g: f.gens, r: f.regions.map((r) => REGIONS.indexOf(r)), stage: f.stage,
  def: f.defaultOnly ? 1 : 0, mega: f.megas ? 1 : 0, gmax: f.gmax ? 1 : 0, alt: f.alternate ? 1 : 0,
  regv: f.regionalVariants ? f.variantRegions.map((r) => REGIONS.indexOf(r)) : [],
  spm: f.special.reduce((a, s) => a | SPECIAL_MASK[s], 0),
  type: f.type ?? '', ab: f.ability ? DEXD.ab.indexOf(f.ability) : -1,
  stat: f.stat.on ? (f.stat.stat === 'any' ? -2 : STAT_KEYS.indexOf(f.stat.stat)) : -1, min: f.stat.min,
  bmin: f.bst.on ? f.bst.min : 0, bmax: f.bst.on ? f.bst.max : 999,
});
const toProtoVis = (v: Visibility) =>
  v.kind === 'everyone' ? { m: 'all' } : v.kind === 'faceDown' ? { m: 'none' }
  : { m: v.kind === 'only' ? 'only' : 'except', w: v.player };
const fromProtoVis = (v: { m: string; w?: string }): Visibility =>
  v.m === 'all' ? { kind: 'everyone' } : v.m === 'none' ? { kind: 'faceDown' }
  : { kind: v.m === 'only' ? 'only' : 'everyoneExcept', player: v.w as PlayerId };

function toProto(a: Action): unknown {
  switch (a.type) {
    case 'roll': return { t: 'roll', f: toProtoFilter(a.filter), n: a.count, zone: a.zone, vis: toProtoVis(a.visibility) };
    case 'take': return { t: 'take', card: a.card, who: a.player };
    case 'cover': return { t: 'cover', card: a.card, by: a.by, ...(a.mon ? { mon: idx(a.mon) } : {}), ...(a.filter ? { f: toProtoFilter(a.filter) } : {}) };
    case 'show': return { t: 'show', card: a.card };
    case 'showZone': return { t: 'showzone', zone: a.zone };
    case 'unmask': return { t: 'reveal', card: a.card };
    case 'move': return { t: 'move', card: a.card, zone: a.zone };
    case 'setVisibility': return { t: 'vis', card: a.card, vis: toProtoVis(a.visibility) };
    case 'discard': return { t: 'discard', card: a.card };
    case 'reroll': return { t: 'reroll', card: a.card, ...(a.filter ? { f: toProtoFilter(a.filter) } : {}) };
    case 'clearZone': return { t: 'clear', zone: a.zone };
    case 'addZone': return { t: 'zone', id: a.id, name: a.name };
    case 'setRules': return { t: 'rules', rules: a.rules };
  }
}

// ---------------------------------------------------------------------------
// Random drafts
// ---------------------------------------------------------------------------
function randomDraft(seed: number) {
  const rnd = mulberry32(seed * 7919);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
  const chance = (p: number) => rnd() < p;
  const players = 2 + Math.floor(rnd() * 4);
  const pids = Array.from({ length: players }, (_, i) => `p${i + 1}` as PlayerId);
  const zones = ['table', ...pids.flatMap((p) => [`team-${p}`, `boost-${p}`]), 'discard'];
  const clearable = () => zones.filter((z) => !z.startsWith('team-'));
  let cards = 0;

  const filter = (): PoolFilter => {
    const f = structuredClone(DEFAULT_FILTER);
    if (chance(0.3)) f.gens = f.gens.filter(() => chance(0.5));
    if (chance(0.2)) f.regions = f.regions.filter(() => chance(0.6));
    if (chance(0.3)) f.stage = pick(['all', 'final', 'basic', 'middle', 'nfe', 'single'] as const);
    if (chance(0.1)) f.defaultOnly = true;
    if (chance(0.2)) f.megas = false;
    if (chance(0.2)) f.gmax = false;
    if (chance(0.2)) f.alternate = false;
    if (chance(0.2)) f.variantRegions = f.variantRegions.filter(() => chance(0.5));
    if (chance(0.1)) f.regionalVariants = false;
    if (chance(0.2)) f.special = f.special.filter(() => chance(0.6));
    if (chance(0.15)) f.type = pick(dex.allTypes());
    if (chance(0.05)) f.ability = pick(dex.allAbilities());
    if (chance(0.25)) f.stat = { on: true, stat: pick(['any', ...STAT_KEYS] as const), min: 60 + Math.floor(rnd() * 100) };
    if (chance(0.2)) f.bst = { on: true, min: Math.floor(rnd() * 500), max: 400 + Math.floor(rnd() * 400) };
    return f;
  };
  const vis = (): Visibility => {
    const k = pick(['everyone', 'everyone', 'only', 'everyoneExcept', 'faceDown'] as const);
    return k === 'everyone' || k === 'faceDown' ? { kind: k } : { kind: k, player: pick(pids) };
  };
  const card = () => `c${1 + Math.floor(rnd() * Math.max(1, cards + 1))}`; // sometimes one past the end

  const log: Action[] = [];
  const steps = 20 + Math.floor(rnd() * 40);
  for (let i = 0; i < steps; i++) {
    const kind = pick(['round', 'round', 'round', 'roll', 'roll', 'take', 'take', 'cover', 'cover', 'show', 'showZone', 'unmask',
      'move', 'setVisibility', 'discard', 'reroll', 'reroll', 'clearZone', 'addZone', 'setRules', 'setRules', 'setRules'] as const);
    switch (kind) {
      case 'round': {
        // A realistic round: table deal, the picker's boosters, maybe a cover, then a table pick.
        const picker = pick(pids);
        const n = 1 + Math.floor(rnd() * 4);
        const f = filter();
        const first = cards + 1;
        cards += 2 * n;
        log.push({ type: 'roll', filter: f, count: n, zone: 'table', visibility: vis() });
        log.push({ type: 'roll', filter: f, count: n, zone: `boost-${picker}`, visibility: { kind: 'only', player: picker } });
        const target = `c${first + Math.floor(rnd() * n)}`;
        if (chance(0.4)) log.push({ type: 'cover', card: target, by: pick(pids), ...(chance(0.5) ? { mon: pick(dex.entries).id } : {}) });
        log.push({ type: 'take', card: target, player: picker });
        break;
      }
      case 'roll': {
        const count = 1 + Math.floor(rnd() * 6);
        cards += count;
        log.push({ type: 'roll', filter: filter(), count, zone: chance(0.6) ? 'table' : pick(zones), visibility: vis() });
        break;
      }
      case 'take': log.push({ type: 'take', card: card(), player: pick(pids) }); break;
      case 'cover':
        log.push(chance(0.5)
          ? { type: 'cover', card: card(), by: pick([...pids, 'host' as const]), mon: pick(dex.entries).id }
          : { type: 'cover', card: card(), by: pick([...pids, 'host' as const]), ...(chance(0.5) ? { filter: filter() } : {}) });
        break;
      case 'show': log.push({ type: 'show', card: card() }); break;
      case 'showZone': log.push({ type: 'showZone', zone: pick(zones) }); break;
      case 'unmask': log.push({ type: 'unmask', card: card() }); break;
      case 'move': log.push({ type: 'move', card: card(), zone: pick(zones) }); break;
      case 'setVisibility': log.push({ type: 'setVisibility', card: card(), visibility: vis() }); break;
      case 'discard': log.push({ type: 'discard', card: card() }); break;
      case 'reroll': log.push({ type: 'reroll', card: card(), ...(chance(0.7) ? { filter: filter() } : {}) }); break;
      case 'clearZone': log.push({ type: 'clearZone', zone: pick(clearable()) }); break;
      case 'addZone': {
        const id = `z${i}`;
        zones.splice(zones.length - 1, 0, id);
        log.push({ type: 'addZone', id, name: `Zone ${i}` });
        break;
      }
      case 'setRules': {
        const rule = pick(RULE_IDS);
        log.push({ type: 'setRules', rules: { [rule]: pick(RULES[rule].options as readonly { value: string }[]).value } });
        break;
      }
    }
  }
  return { ...createDraft({ playerCount: players, seed: 1000 + seed }), log };
}

// ---------------------------------------------------------------------------
// The comparison
// ---------------------------------------------------------------------------
describe('parity with the prototype engine', () => {
  const DRAFTS = 150;

  it(`matches the prototype on ${DRAFTS} random drafts`, () => {
    let actions = 0;
    let cardsCompared = 0;
    const noteKinds = new Map<string, number>();
    for (let n = 1; n <= DRAFTS; n++) {
      const draft = randomDraft(n);
      actions += draft.log.length;
      const proto = loadPrototype(DEXD, { getElementById: () => null });
      proto.S.seed = draft.seed;
      proto.setCount(draft.playerCount);
      const p = proto.replay(draft.log.map(toProto));
      const ours = replay(draft, dex);
      const where = `draft #${n} (seed ${draft.seed})`;

      expect(ours.zones.map((z) => z.id), where).toEqual(p.zones.map((z) => z.id));
      expect(ours.order, where).toEqual(p.order);
      expect(ours.rules, where).toEqual(p.rules);
      expect(ours.notes, where).toEqual(draft.log.map((_, i) => p.notes[i] ?? ''));
      expect([...ours.dealt].map(idx).sort(), where).toEqual([...p.dealt].sort());
      for (const note of ours.notes) {
        for (const part of note.split(', ').filter(Boolean)) {
          const kind = part.replace(/:.*|\d+|the real .*|with .*/g, '').trim();
          noteKinds.set(kind, (noteKinds.get(kind) ?? 0) + 1);
        }
      }

      for (const [id, pc] of Object.entries(p.cards)) {
        const c: Card = ours.cards[id];
        expect(
          { mon: idx(c.mon), zone: c.zone, vis: c.visibility, cover: c.cover && { mon: idx(c.cover.mon), by: c.cover.by }, rr: c.rerolls, ck: c.keptCoverGender },
          `${where} card ${id}`,
        ).toEqual({ mon: pc.mon, zone: pc.zone, vis: fromProtoVis(pc.vis), cover: pc.cover, rr: pc.rr, ck: !!pc.ck });
        // Genders, both as the real mon and as a cover/kept-cover.
        for (const asCover of [false, true]) {
          const key = `${id}${asCover ? 'c' : ''}:${pc.rr}`;
          expect(genderOf(draft.seed, id, c.rerolls, asCover, dex.get(c.mon).genderRate), `${where} gender ${key}`)
            .toBe(proto.genderOf(pc.mon, key));
        }
        cardsCompared++;
      }
    }
    // Make sure the random drafts actually exercised things.
    expect(actions).toBeGreaterThan(DRAFTS * 20);
    expect(cardsCompared).toBeGreaterThan(DRAFTS * 10);
    // Every kind of engine outcome must have happened a fair number of times.
    for (const kind of ['only  matched', 'pool empty', 'card no longer exists', 'took the lie', 'got', 'burned', 'paired']) {
      expect(noteKinds.get(kind) ?? 0, `"${kind}" notes (seen: ${JSON.stringify([...noteKinds])})`).toBeGreaterThan(10);
    }
  }, 60_000);
});
