/**
 * Compares public/data/pokedex.json with the dataset embedded in
 * prototype/pokedraft-prototype.html, field by field.
 *
 *   npx tsx scripts/compare-prototype.ts
 *
 * Useful after rebuilding the Pokédex: the prototype was playtested, so any
 * difference should be explainable.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PokedexFile, PokedexEntry } from '../src/data/pokedex.ts';
import { REGIONS } from '../src/data/pokedex.ts';

const html = readFileSync(join(process.cwd(), 'prototype', 'pokedraft-prototype.html'), 'utf8');
const line = html.split('\n').find((l) => l.startsWith('const DEXD = '));
if (!line) throw new Error('Prototype dataset not found');
const DEXD = JSON.parse(line.slice('const DEXD = '.length).replace(/;\s*$/, '')) as {
  ab: string[];
  m: [string, number, number, string, number, number, number, number, number, number, number, number, number, number, number, number[]][];
};

const STAGES = ['single', 'basic', 'middle', 'final'];
const KINDS = ['default', 'mega', 'gmax', 'regional', 'alternate'];
const SPECIAL: [number, string][] = [[1, 'subLegendary'], [2, 'legendary'], [4, 'mythical'], [8, 'paradox'], [16, 'ultraBeast']];

const proto = new Map(
  DEXD.m.map((r) => [
    r[0],
    {
      num: r[1],
      gen: r[2],
      types: r[3],
      stats: r.slice(4, 10).join('/'),
      stage: STAGES[r[10]],
      formKind: KINDS[r[11]],
      region: REGIONS[r[12]],
      special: SPECIAL.filter(([b]) => r[13] & b).map(([, s]) => s).join(','),
      genderRate: r[14] < 0 ? -1 : Math.round(r[14] * 8),
      abilities: r[15].map((i) => DEXD.ab[i]).join('/'),
    },
  ]),
);

const dex = JSON.parse(readFileSync(join(process.cwd(), 'public', 'data', 'pokedex.json'), 'utf8')) as PokedexFile;
const ours = new Map(dex.entries.map((e) => [e.name, e]));
const view = (e: PokedexEntry) => ({
  num: e.num,
  gen: e.gen,
  types: e.types.join('/'),
  stats: [e.stats.hp, e.stats.atk, e.stats.def, e.stats.spa, e.stats.spd, e.stats.spe].join('/'),
  stage: e.stage,
  formKind: e.formKind,
  region: e.region,
  special: e.special.join(','),
  genderRate: e.genderRate,
  abilities: e.abilities.join('/'),
});

console.log(`Prototype ${proto.size} entries, ours ${ours.size}.`);
const added = [...ours.keys()].filter((n) => !proto.has(n));
const removed = [...proto.keys()].filter((n) => !ours.has(n));
console.log(`\nOnly in ours (${added.length}): ${added.join(', ')}`);
console.log(`\nOnly in prototype (${removed.length}): ${removed.join(', ')}`);

const diffs: Record<string, string[]> = {};
for (const [name, p] of proto) {
  const e = ours.get(name);
  if (!e) continue;
  const o = view(e);
  for (const k of Object.keys(p) as (keyof typeof p)[]) {
    if (String(p[k]) !== String(o[k])) (diffs[k] ??= []).push(`${name}: ${p[k]} → ${o[k]}`);
  }
}
for (const [k, list] of Object.entries(diffs)) {
  console.log(`\nField "${k}" differs for ${list.length} (prototype → ours):\n  ${list.join('\n  ')}`);
}
if (!Object.keys(diffs).length) console.log('\nNo field differences on shared entries.');
