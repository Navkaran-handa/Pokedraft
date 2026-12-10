/**
 * Builds public/data/pokedex.json from PokéAPI + Showdown data.
 *
 *   npm run build:dex
 *
 * Run it by hand when new Pokémon come out, then commit the output.
 * Network responses are cached in .cache/; delete that folder to refetch.
 *
 * Pipeline:
 *   1. Download every PokéAPI pokémon (with its forms) and the sprite-repo listing.
 *   2. Match every PokéAPI pokémon row and non-default form to a Showdown ID
 *      (match.ts). Unmatched names fail the build.
 *   3. Keep the ones Showdown's data says are draftable (showdown.ts policy).
 *   4. Check the reverse: every draftable Showdown species has PokéAPI data.
 *   5. Build entries: stats/types/abilities/gender/gen/sprites from PokéAPI;
 *      formKind/special/stage/names/IDs from Showdown.
 *   6. Write the JSON plus a report (scripts/pokedex/report.md).
 */
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { Species } from '@pkmn/dex';
import type { PokedexEntry, PokedexFile, Stats } from '../src/data/pokedex.ts';
import { CACHE_DIR, liveRequests } from './pokedex/cache.ts';
import { matchPokeApiName } from './pokedex/match.ts';
import { loadAllPokemon, type ApiForm, type ApiPokemon } from './pokedex/pokeapi.ts';
import { regionOf } from './pokedex/regions.ts';
import {
  draftableSpecies, exclusionReason, fixedGenderRate, formKindOf, species, specialOf, stageOf, toID,
} from './pokedex/showdown.ts';
import { loadSpriteIndex, RAW_BASE } from './pokedex/sprite-index.ts';
import { chooseSprites } from './pokedex/sprites.ts';

const OUT_FILE = join(process.cwd(), 'public', 'data', 'pokedex.json');
const REPORT_FILE = join(process.cwd(), 'scripts', 'pokedex', 'report.md');

/** One PokéAPI thing that could become an entry: a pokémon row, or a form of one. */
interface Source {
  label: string; // PokéAPI name
  pokemon: ApiPokemon;
  form: ApiForm | undefined; // set for form-only sources (e.g. arceus-fire)
}

const report: string[] = [];
const log = (line = '') => {
  report.push(line);
  console.log(line);
};
const errors: string[] = [];

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const titleCase = (slug: string) => slug.split('-').map(capitalize).join(' ');

// ---------------------------------------------------------------------------
// 1. Load
// ---------------------------------------------------------------------------
const pokemon = await loadAllPokemon();
const sprites = await loadSpriteIndex();
const draftable = draftableSpecies();

// ---------------------------------------------------------------------------
// 2–3. Match every PokéAPI pokémon and non-default form
// ---------------------------------------------------------------------------
const bySpecies = new Map<string, Source[]>();
const excluded: { label: string; reason: string }[] = [];
const unmatched: string[] = [];
const matchHow: Record<string, number> = {};

function consider(src: Source, defaultOf?: string) {
  const m = matchPokeApiName(src.label, defaultOf);
  if (m.kind === 'unmatched') return unmatched.push(src.label);
  if (m.kind === 'excluded') return excluded.push({ label: src.label, reason: m.reason });
  const s = species(m.id);
  if (!s) return errors.push(`Override for ${src.label} names unknown Showdown ID "${m.id}"`);
  const reason = exclusionReason(s);
  if (reason) return excluded.push({ label: `${src.label} (${s.name})`, reason });
  matchHow[m.how] = (matchHow[m.how] ?? 0) + 1;
  const list = bySpecies.get(s.id) ?? [];
  list.push(src);
  bySpecies.set(s.id, list);
}

for (const p of pokemon) {
  consider({ label: p.name, pokemon: p, form: undefined }, p.is_default ? p.pokemonspecy.name : undefined);
  // Non-default forms that PokéAPI doesn't give their own pokémon row
  // (Arceus types, Genesect drives, Vivillon patterns, …).
  for (const f of p.pokemonforms) {
    if (!f.is_default && f.name !== p.name) consider({ label: f.name, pokemon: p, form: f });
  }
}

// Two PokéAPI sources for one Showdown species means a matching mistake.
for (const [id, list] of bySpecies) {
  if (list.length > 1) errors.push(`${id} matched by several PokéAPI entries: ${list.map((s) => s.label).join(', ')}`);
}

// ---------------------------------------------------------------------------
// 4. Reverse check: every draftable Showdown species has PokéAPI data
// ---------------------------------------------------------------------------
const missing = [...draftable.values()].filter((s) => !bySpecies.has(s.id));
for (const s of missing) errors.push(`No PokéAPI data for draftable Showdown species ${s.name}`);

// ---------------------------------------------------------------------------
// 5. Build entries (in Showdown's dex order: by number, base form first)
// ---------------------------------------------------------------------------
const STAT_KEYS: Record<string, keyof Omit<Stats, 'bst'>> = {
  hp: 'hp', attack: 'atk', defense: 'def', 'special-attack': 'spa', 'special-defense': 'spd', speed: 'spe',
};
const mismatches: string[] = [];
const spriteTiers: Record<string, number> = {};
const spriteFallbacks: string[] = [];
let spriteBytes = 0;

/**
 * The sprite repo names form files "<num>-<form>" (e.g. 172-spiky-eared.gif),
 * but PokéAPI's form records don't always link them. Only used when the
 * listed form sprites are missing; every path is still checked to exist.
 */
function guessedFormSprites(num: number, formName: string) {
  const at = (folder: string, ext: string) => ({
    front_default: `${RAW_BASE}sprites/pokemon/${folder}/${num}-${formName}.${ext}`,
    front_shiny: `${RAW_BASE}sprites/pokemon/${folder}/shiny/${num}-${formName}.${ext}`,
  });
  return {
    sd: at('other/showdown', 'gif'),
    bw: at('versions/generation-v/black-white/animated', 'gif'),
  };
}

/**
 * Species-level stage from PokéAPI's evolves_from links, used only to
 * cross-check Showdown's form-aware stage on default forms.
 */
const hasChild = new Set(pokemon.map((p) => p.pokemonspecy.evolves_from_species_id).filter((x) => x != null));
function pokeApiStage(p: ApiPokemon): string {
  const prevo = p.pokemonspecy.evolves_from_species_id != null;
  const evos = hasChild.has(p.pokemonspecy.id);
  return !prevo && !evos ? 'single' : !prevo ? 'basic' : evos ? 'middle' : 'final';
}

function buildEntry(s: Species, src: Source): PokedexEntry | undefined {
  const { pokemon: p, form } = src;

  const stats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, bst: 0 };
  for (const st of p.pokemonstats) stats[STAT_KEYS[st.stat.name]] = st.base_stat;
  stats.bst = stats.hp + stats.atk + stats.def + stats.spa + stats.spd + stats.spe;

  const typeRows = form?.pokemonformtypes.length ? form.pokemonformtypes : p.pokemontypes;
  const types = [...typeRows].sort((a, b) => a.slot - b.slot).map((t) => capitalize(t.type.name));

  // Abilities come from Showdown: it's form-aware (PokéAPI gives form-only
  // entries like Pichu-Spiky-eared their parent's list, and has none yet for
  // the newest Megas), it folds ability variants PokéAPI splits into separate
  // rows (Greninja's Battle Bond, Zygarde's Power Construct), and its names are
  // the ones Showdown export needs ("As One (Glastrier)"). Slot order:
  // 0, 1, hidden, then special. PokéAPI's list is cross-checked below.
  const abilities = Object.values(s.abilities) as string[];
  const apiAbilities = [...p.pokemonabilities]
    .sort((a, b) => a.slot - b.slot)
    .map((a) => a.ability.abilitynames[0]?.name ?? titleCase(a.ability.name));

  const ownForm = form ?? p.pokemonforms.find((f) => f.is_default) ?? p.pokemonforms[0];
  const gen = ownForm?.versiongroup?.generation_id ?? p.pokemonspecy.generation_id;

  const region = regionOf(s);
  if (!region) {
    errors.push(`No region for ${s.name} (#${s.num})`);
    return undefined;
  }

  // Sprites: the form's own sprites first; the pokémon row's as a last resort.
  const formSprites = form?.pokemonformsprites[0];
  const rowSprites = p.pokemonsprites[0] ?? {};
  const ownSprites = form ? [formSprites ?? {}, guessedFormSprites(s.num, form.form_name)] : [rowSprites];
  const chosen = form ? chooseSprites(sprites, ownSprites, [rowSprites]) : chooseSprites(sprites, ownSprites);
  if (!chosen) {
    errors.push(`No sprite at all for ${s.name}`);
    return undefined;
  }
  if (form && !chooseSprites(sprites, ownSprites)) {
    spriteFallbacks.push(`${s.name} (uses ${p.name}'s sprite)`);
  }
  spriteTiers[chosen.tier] = (spriteTiers[chosen.tier] ?? 0) + 1;
  spriteBytes += chosen.bytes;
  const { tier: _tier, bytes: _bytes, ...spriteFields } = chosen;

  const entry: PokedexEntry = {
    id: s.id,
    name: s.name,
    baseSpecies: s.baseSpecies,
    num: s.num,
    gen,
    region,
    types,
    stats,
    abilities,
    stage: stageOf(s, draftable),
    formKind: formKindOf(s),
    special: specialOf(s),
    genderRate: fixedGenderRate(s) ?? p.pokemonspecy.gender_rate,
    sprites: spriteFields,
  };

  // Cross-check against Showdown; differences are reported, not fatal.
  const sdTypes = s.types.join('/');
  if (sdTypes !== types.join('/')) mismatches.push(`${s.name}: types PokéAPI ${types.join('/')} vs Showdown ${sdTypes}`);
  const sdStats = s.baseStats;
  const statDiff = (['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const).filter((k) => sdStats[k] !== stats[k]);
  if (statDiff.length) {
    mismatches.push(`${s.name}: stats ${statDiff.map((k) => `${k} ${stats[k]} vs ${sdStats[k]}`).join(', ')}`);
  }
  // PokéAPI ability slugs ("as-one-glastrier") compared by ID with Showdown's names.
  const apiAbil = p.pokemonabilities.map((a) => toID(a.ability.name)).sort().join(',');
  const sdAbil = abilities.map(toID).sort().join(',');
  if (!form && apiAbil !== sdAbil) {
    mismatches.push(`${s.name}: abilities Showdown ${abilities.join('/')} vs PokéAPI ${apiAbilities.join('/') || '(none)'}`);
  }
  if (entry.formKind === 'default' && pokeApiStage(p) !== entry.stage) {
    mismatches.push(`${s.name}: stage Showdown ${entry.stage} vs PokéAPI ${pokeApiStage(p)}`);
  }
  if (s.gen !== gen) mismatches.push(`${s.name}: gen PokéAPI ${gen} vs Showdown ${s.gen}`);
  if (p.pokemonspecy.id !== s.num) mismatches.push(`${s.name}: dex number PokéAPI ${p.pokemonspecy.id} vs Showdown ${s.num}`);

  return entry;
}

const entries: PokedexEntry[] = [];
for (const s of draftable.values()) {
  const src = bySpecies.get(s.id)?.[0];
  if (!src) continue;
  const e = buildEntry(s, src);
  if (e) entries.push(e);
}

// ---------------------------------------------------------------------------
// 6. Report + output
// ---------------------------------------------------------------------------
const countBy = (f: (e: PokedexEntry) => string | string[]) => {
  const out: Record<string, number> = {};
  for (const e of entries) {
    const keys = f(e);
    for (const k of Array.isArray(keys) ? (keys.length ? keys : ['regular']) : [keys]) out[k] = (out[k] ?? 0) + 1;
  }
  return Object.entries(out).map(([k, v]) => `${k} ${v}`).join(' · ');
};

const pkg = createRequire(import.meta.url)('@pkmn/dex/package.json') as { version: string };
const fetchedAt = statSync(join(CACHE_DIR, 'pokeapi', 'count.json')).mtime.toISOString().slice(0, 10);

log('# Pokédex build report');
log();
log(`PokéAPI data fetched ${fetchedAt} (${pokemon.length} pokémon rows); @pkmn/dex ${pkg.version}. Live requests this run: ${liveRequests}.`);
log();
log(`**Total entries: ${entries.length}**`);
log();
log(`- By region: ${countBy((e) => e.region)}`);
log(`- By generation: ${countBy((e) => `Gen ${e.gen}`)}`);
log(`- By formKind: ${countBy((e) => e.formKind)}`);
log(`- By special: ${countBy((e) => e.special)}`);
log(`- By stage: ${countBy((e) => e.stage)}`);
log(`- Matched by: ${Object.entries(matchHow).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
log(`- Sprites: ${Object.entries(spriteTiers).map(([k, v]) => `${k} ${v}`).join(' · ')} (front sprites total ${(spriteBytes / 1e6).toFixed(0)} MB)`);
log();
// Spot checks: one compact line per entry the spec calls out (Checkpoint 1).
const SPOT_CHECKS = ['Combee', 'Kyogre-Primal', 'Dugtrio-Alola', 'Iron Valiant', 'Rotom-Wash', 'Charizard-Gmax'];
log('## Spot checks');
log();
for (const name of SPOT_CHECKS) {
  const e = entries.find((x) => x.name === name);
  if (!e) {
    errors.push(`Spot check entry missing: ${name}`);
    continue;
  }
  const st = e.stats;
  const gender = e.genderRate < 0 ? 'genderless' : `${e.genderRate}/8 female`;
  log(
    `- **${e.name}** (\`${e.id}\`, #${e.num}, Gen ${e.gen}, ${e.region}): ${e.types.join('/')} · ` +
      `${st.hp}/${st.atk}/${st.def}/${st.spa}/${st.spd}/${st.spe} (BST ${st.bst}) · ${e.abilities.join(', ')} · ` +
      `stage ${e.stage} · formKind ${e.formKind} · special [${e.special.join(', ')}] · ${gender} · ` +
      `sprite ${e.sprites.front}${e.sprites.female ? ` (female ${e.sprites.female})` : ''}`,
  );
}
log();
log(`## Unmatched PokéAPI names (${unmatched.length})`);
log();
log(unmatched.length ? unmatched.map((n) => `- ${n}`).join('\n') : 'None.');
log();
log(`## Sprite fallbacks (${spriteFallbacks.length})`);
log();
log(spriteFallbacks.length ? spriteFallbacks.map((n) => `- ${n}`).join('\n') : 'None.');
log();
log(`## Excluded (${excluded.length})`);
log();
const byReason = new Map<string, string[]>();
for (const x of excluded) byReason.set(x.reason, [...(byReason.get(x.reason) ?? []), x.label]);
for (const [reason, labels] of [...byReason].sort((a, b) => b[1].length - a[1].length)) {
  log(`- **${reason}** (${labels.length}): ${labels.join(', ')}`);
}
log();
log(`## PokéAPI vs Showdown differences (${mismatches.length}, informational: stats, types and gen use PokéAPI; abilities use Showdown)`);
log();
log(mismatches.length ? mismatches.map((n) => `- ${n}`).join('\n') : 'None.');
log();
if (errors.length || unmatched.length) {
  log(`## ERRORS (${errors.length + unmatched.length})`);
  log();
  for (const e of errors) log(`- ${e}`);
  for (const n of unmatched) log(`- Unmatched PokéAPI name not covered by the override table: ${n}`);
}

mkdirSync(join(process.cwd(), 'scripts', 'pokedex'), { recursive: true });
writeFileSync(REPORT_FILE, report.join('\n') + '\n');

if (errors.length || unmatched.length) {
  console.error(`\nBuild FAILED: ${errors.length + unmatched.length} problem(s). pokedex.json was not written.`);
  process.exit(1);
}

const file: PokedexFile = { generatedAt: fetchedAt, spriteBase: RAW_BASE, count: entries.length, entries: [] };
// One entry per line: compact, but still diff-friendly when the data changes.
const head = JSON.stringify(file).replace(/"entries":\[\]\}$/, '"entries":[\n');
mkdirSync(join(process.cwd(), 'public', 'data'), { recursive: true });
writeFileSync(OUT_FILE, head + entries.map((e) => JSON.stringify(e)).join(',\n') + '\n]}\n');
console.log(`\nWrote ${entries.length} entries to ${OUT_FILE}`);
