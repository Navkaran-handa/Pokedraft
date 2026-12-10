# PokéDraft progress

Read `CLAUDE.md` (the spec) first. This file says where we are, what was decided along the way, and what's next. Update it after every milestone.

## Status

| Phase | State |
|---|---|
| 1. Pokédex data pipeline | Done, approved (user kept the 49 Z-A Megas) |
| 2. Draft engine (`src/engine/`) | **Done, waiting for review at Checkpoint 2** |
| 3. UI | Not started (waits for OK on Checkpoint 2) |
| 4. Saving, presets, export | Not started |

## Phase 1: what exists

- `npm run build:dex` runs `scripts/build-pokedex.ts` and writes `public/data/pokedex.json` (1,316 entries, 591 KB, 71 KB gzipped, one entry per line) plus `scripts/pokedex/report.md` (counts, spot checks, exclusions with reasons, PokéAPI vs Showdown differences). The build fails, without writing anything, if any PokéAPI name is unmatched, two PokéAPI entries map to one Showdown ID, or a draftable Showdown species has no PokéAPI data.
- `npx tsx scripts/compare-prototype.ts` diffs the output against the prototype's embedded dataset, field by field.
- Entry type: `src/data/pokedex.ts` (shared with the app later).
- Modules in `scripts/pokedex/`:
  - `cache.ts`: disk cache in `.cache/` (gitignored) and a throttle.
  - `pokeapi.ts`: GraphQL download.
  - `sprite-index.ts`: listing of the sprite repo.
  - `showdown.ts`: inclusion policy, formKind, special, stage and gender.
  - `match.ts`: PokéAPI → Showdown names, with the override table.
  - `regions.ts`
  - `sprites.ts`: sprite choice.

### Decisions made in Phase 1 (technical calls, reported at Checkpoint 1)

- **PokéAPI via GraphQL** (`graphql.pokeapi.co/v1beta2`; the old `beta.pokeapi.co` endpoint is dead): 10 paged queries, JSON paths trimmed server-side, cached on disk. A full fetch is 22 requests including the sprite listing; reruns make 0.
- **Showdown data from `@pkmn/dex`** (0.11.2), not the local fork: it's a pinned npm package, so the build is reproducible anywhere. The fork (`../Pokemon-showdown_custom-battler/pokemon-showdown`) has the same species, Z-A Megas included.
- **Sprites are fetched at runtime** from raw.githubusercontent.com (PokeAPI/sprites repo) and will be cached by a cache-first service worker in Phase 3. They are not downloaded at build time: the chosen front GIFs alone are 129 MB, and about 2.5× that with shiny and female variants. Every sprite path in the JSON was checked against a listing of the repo. 1,257 entries use Showdown GIFs and 59 use Black/White animated GIFs (mostly the newest Megas, Paradoxes and Ogerpon). 102 have female sprites.
- **Inclusion policy** = Showdown species, minus: CAP/Custom/LGPE/Pokéstar, Totems, cosmetic formes, battle-only formes except Mega/Primal/Gmax, plus a short explicit list (`EXCLUDED_FORMS` in `showdown.ts`): Pikachu caps/costumes, Vivillon-Fancy/Pokeball, the authentic/counterfeit teapot and cup forms, Greninja-Bond and Eternatus-Eternamax.
- **Abilities come from Showdown**, not PokéAPI. Showdown's lists are form-aware, include merged ability variants (Battle Bond, Power Construct), and use the exact names Showdown export needs. PokéAPI has no abilities for the newest Megas. This matches the prototype exactly. Stats, types, gen and gender rate come from PokéAPI; formKind, special, stage, IDs and names come from Showdown.
- **Stage** comes from Showdown's form-aware prevo/evos, so Meowth-Galar evolves while Kantonian Farfetch'd doesn't. Megas and Gmax use the form they change from. The only override is Meltan → Melmetal, a GO-only evolution that Showdown doesn't link.
- **Minior** is the Core form (Showdown's base; Meteor is battle-only there), as in the prototype.

### Differences from the prototype dataset (1,268 entries → 1,316)

- +49 Legends Z-A Megas (Raichu-Mega-X/Y, Clefable-Mega, …, Baxcalibur-Mega). PokéAPI and Showdown both have them, and so does the fork. To drop them, filter out `isNonstandard === 'Future'` in `showdown.ts`.
- +1 Pikachu-Gmax: the spec includes Gmax forms, and the prototype had dropped every Pikachu form.
- −2 Vivillon-Fancy and Vivillon-Pokeball: the spec says to exclude Vivillon patterns.
- Stage changes on 6 entries. Meowth-, Eevee- and Duraludon-Gmax are now `basic`, because the spec says Gmax inherits the base form's position. Meltan, Melmetal and Melmetal-Gmax are now `basic`/`final`.
- Every other field (num, gen, region, types, stats, abilities, formKind, special, gender) matches the prototype on all 1,266 shared entries.

## Phase 2: what exists

`src/engine/` is framework-free TypeScript with no DOM and no imports outside `src/data/pokedex.ts`. `index.ts` is the public entry point.

| File | What it does |
|---|---|
| `types.ts` | `Draft` (`{seed, playerCount, names, log}`), `Action` union, `Card`, `Zone`, `Visibility`, `DraftState`, zone-ID helpers |
| `replay.ts` | `replay(draft, dex, {fixedRules?})`, the whole engine, ported from the prototype. Rule checks are marked `RULE HOOK` |
| `rules.ts` | Rule registry (`RULES`: label, logLabel, options, default, hook), `DEFAULT_RULES`, `applyRuleChange` |
| `filters.ts` | `PoolFilter`, `DEFAULT_FILTER`/`openFilter()` (fully open), `matchesFilter`, `whyNot`, `summarizeFilter`, labels for stages/specials/stats |
| `pool.ts` | `poolFor`/`poolSize`/`whyNotInPool`: the exact pool replay draws from (filter + duplicates rule) |
| `visibility.ts` | `canSee`, `viewCard(card, viewer, dex, seed)`: what a viewer sees (cover or real mon, gender, badges) |
| `gender.ts` | `genderOf(seed, cardId, rerolls, isCover, genderRate)`: a hash, not the main RNG |
| `history.ts` | `createDraft`, `addAction`, `undo`, `rewindTo`, `resetDraft`, `newSeedDraft`, `renamePlayer`, `rerunPreview`, `keepRerun` |
| `describe.ts` | Log line text, zone and visibility labels |
| `quickRounds.ts` | The four quick rounds as action builders |
| `dex.ts` | `Dex` lookup class (passed in, never imported) |
| `rng.ts` | mulberry32 + FNV-1a hash (same as the prototype) |

Tests: `npm test` runs 103 Vitest tests in `src/engine/__tests__/`.
- `prototype-parity.test.ts` loads the prototype's own `replay()`/`match()`/`genderOf()` out of the HTML file. It runs them and our engine on 150 random drafts (realistic rounds plus random actions) and compares everything: zones, positions, mons, visibility, covers, rerolls, notes, rules, dealt set and genders. It also requires every kind of outcome to occur at least 10 times. Four deliberately planted bugs were each caught by the suite.
- Engine-side regression checklist items covered: 1, 4, 5, 7, 8, 9, 11, 13, and the engine half of 12. Items 2, 3, 6, 10 and the UI half of 12 are UI behavior, for Playwright in Phase 3.

### Decisions made in Phase 2

- **Actions use readable names and shapes**: `{type: 'take', card, player}`, `{kind: 'only', player}`, and so on. The prototype's short keys (`t`, `vis.m`, `who`) are not used. The parity test translates between the two formats.
- **Cards reference mons by Showdown ID**, not by array index, so saved drafts survive Pokédex rebuilds as long as the IDs exist.
- **Small safety guards the prototype didn't have**: `clearZone` on a team is refused with a note ("teams can't be cleared"); moves, deals or shows to a missing zone, duplicate zone IDs and unknown mon IDs are skipped with a note instead of crashing.
- **`whyNot` wording**: with the "Include regional variants" switch off, it now says so, instead of the prototype's "this regional variant is off".
- **Vite/React are not installed yet**: Phase 2 only needed TypeScript + Vitest. The app scaffold comes in Phase 3.

## Next

1. Wait for the user's OK on Checkpoint 2.
2. Phase 3: scaffold Vite + React + `vite-plugin-pwa` and build the UI on the engine. It should match the prototype's layout and flow, with a cache-first service worker for sprites and Playwright tests for the UI regression items (2, 3, 6, 10, 12). Stop at Checkpoint 3 for playtesting on laptop and phone.
