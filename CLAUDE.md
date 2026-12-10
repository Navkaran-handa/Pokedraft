# PokéDraft: spec for the real app

## What this is

An installable web app (PWA) for running Pokémon drafts with friends on **one shared device**, passing the screen between players. It's a general-purpose draft table, not a single draft format: the app gives us cards, zones, a randomizer, visibility and a log, and the draft rules are settings we can change at any time, even in the middle of a draft.

A working prototype is included: `prototype/pokedraft-prototype.html` (open it in a browser). **Where this spec says nothing, the prototype's behavior is the source of truth.** It was playtested and every quirk in the "Regression checklist" below came from real use. Read its script before designing the data model; the reducer, visibility rules and filters there are already correct and should be ported, not reinvented.

This sits next to my self-hosted Pokémon Showdown fork (the "Goober Fusions" format). Keep it as its own repo/folder (e.g. `./pokedraft/`); don't put it inside the Showdown repos.

## Decisions already made (don't revisit without asking me)

- **Local-first, no server.** One device, pass-the-screen. Hidden information is protected by the "pass the screen" curtain and by players not peeking at the Host view. No accounts, no backend.
- **Installable web app**, not a native app: works offline once installed, home-screen icon, full screen. Must work well on a phone, a tablet and a laptop.
- **PokéAPI is the main data source** (it has the data and the animated sprites we want), downloaded once at build time and cached. Never hit PokéAPI live per draft.
- **Pool filters start fully open.** Nothing is excluded unless a player turns a filter on.
- **Rules are data, not code.** Every rule is a setting stored in the draft log.

## Suggested stack (your call, tell me if you pick differently and why)

Vite + TypeScript + React (or Svelte), a pure reducer for draft state, `vite-plugin-pwa` for install/offline, IndexedDB (via `idb`) for saved drafts, Vitest for unit tests, Playwright for end-to-end tests. Keep the draft engine in a framework-free `src/engine/` folder so it's easy to test and could later be reused by a server if we ever go online.

## Phase 1: Pokédex data pipeline

A script `scripts/build-pokedex.ts` that produces `public/data/pokedex.json`. Run it manually when new Pokémon come out; commit the output.

### Sources

- **PokéAPI**, for stats, types, abilities, gender rate, generation, evolution chains, forms and sprites. Follow the fair use policy: cache every response on disk (`.cache/pokeapi/`), throttle requests, and never refetch what's cached. Prefer the `PokeAPI/api-data` static JSON repo or one GraphQL query over thousands of REST calls; pick whichever is simplest and tell me.
- **Showdown data** (`@pkmn/dex` from npm, or my local fork's `Dex`), for the things PokéAPI doesn't classify: Sub-Legendary vs box Legendary, Paradox, Ultra Beast, Mega/Primal/Gigantamax flags, which forms are cosmetic, and Showdown IDs. PokéAPI only has `is_legendary` and `is_mythical`, which isn't enough for the Special Pokémon filter.
- The build script must **match every PokéAPI entry to a Showdown species** (normalize names, then a small override table for forms like Urshifu, Toxtricity, Lycanroc, Necrozma). Print a report of anything unmatched and fail the build if the override table doesn't cover it.

### What to include

Every species and form a player could draft, minus clutter. Exclude: cosmetic-only forms (Vivillon patterns, Alcremie, Pikachu caps and costumes, etc.), Totem forms, in-battle-only forms other than Mega/Primal/Gmax (Zen Mode, Busted, School, Complete, Crowned, Eternamax, Stellar, Terastal, etc.), and CAP/fan-made entries. The prototype's dataset has 1,268 entries; yours should land in the same ballpark. Explain any big difference.

### Fields per entry

| Field | Meaning |
|---|---|
| `id` | Showdown ID (e.g. `dugtrioalola`), used everywhere internally and for export to Showdown |
| `name` | Display name (`Dugtrio-Alola`) |
| `num` | National Dex number |
| `gen` | Generation the species/form was introduced |
| `region` | Region of origin: Kanto, Johto, Hoenn, Sinnoh, Unova, Kalos, Alola, Galar, Hisui, Paldea. Regional variants use their variant region; Hisui-native species (#899–905) are Hisui; Megas/Gmax use their base species' region |
| `types` | 1 or 2 types |
| `stats` | HP/Atk/Def/SpA/SpD/Spe, plus computed BST |
| `abilities` | All abilities including hidden |
| `stage` | `single` (doesn't evolve), `basic`, `middle`, `final`. Megas/Gmax inherit the base form's position |
| `formKind` | `default`, `mega` (includes Primal), `gmax`, `regional`, `alternate` (Rotom-Wash, Urshifu-Rapid-Strike, Giratina-Origin, Meowstic-F, etc.) |
| `special` | Set of `subLegendary`, `legendary` (box/restricted), `mythical`, `paradox`, `ultraBeast`; empty set means regular |
| `genderRate` | PokéAPI's `gender_rate` (eighths female, `-1` genderless). Gendered forms like Meowstic-F are fixed |
| `sprites` | URLs, see below |

### Sprites

Use **animated GIFs**: PokéAPI's `sprites.other.showdown` (front default, front female where it exists, shiny). Fall back to `sprites.versions["generation-v"]["black-white"].animated`, then to HOME or official artwork stills, so every card always has an image. Decide between downloading sprites at build time vs. fetching from `raw.githubusercontent.com` at runtime with a cache-first service worker; consider total size and the offline requirement, and tell me which you chose. Female cards show the female sprite when one exists.

### Checkpoint 1

Show me: total count, counts per region/formKind/special, the unmatched-name report, and spot checks: Combee (female 1/8), Kyogre-Primal (mega formKind, legendary, SpA 180), Dugtrio-Alola (regional, Alola, Ground/Steel), Iron Valiant (paradox, genderless), Rotom-Wash (alternate), Charizard-Gmax (gmax). Wait for my OK.

## Phase 2: Draft engine (`src/engine/`, no UI)

Port the prototype's engine. Everything below is already implemented there in `replay()`.

### Event-sourced state

- A draft is `{ seed, playerCount, names, log: Action[] }`. **State is always `replay(seed, log)`**, a pure function. Never mutate state directly.
- One seeded RNG (mulberry32 or similar) drives every random draw, consumed in log order, so the same seed and log always give the same draft.
- **Genders** are not drawn from the main RNG (so they don't shift other rolls): derive them from `hash(seed, cardId, rerollCount, isCover)` against the species' female ratio.
- Names are labels only; actions reference stable player IDs `p1`…`pN`.

### Concepts

- **Card:** a dealt Pokémon. Has `id`, `mon`, `zone`, `visibility`, optional `cover` (`{ mon, by }`), the filter it was dealt with, and a reroll count.
- **Zone:** Table, each player's Team, each player's Boosters, Discard, plus custom zones anyone can add. Order within a zone matters (positions 1–N are shown on cards and used by pairing).
- **Visibility:** `everyone`, `only(player)`, `everyoneExcept(player)`, `faceDown`. The Host view sees everything.
- **Cover:** a card can be covered with another mon. Everyone except the coverer (and Host) sees the cover as if it were the real card, with no hint that it's a cover.

### Actions

`roll`, `take`, `cover`, `show` (make one card visible to everyone; **cover stays on**), `showZone` (same for a whole zone), `unmask` (remove the cover, show the real mon), `move`, `setVisibility`, `discard`, `reroll`, `clearZone`, `addZone`, `setRules`. Match the prototype's semantics exactly, including:

- `roll` stores the filter used; if fewer mons match than requested, deal what exists and note "only N matched" in the log.
- `reroll` and random `cover` use **the filters at the time of the action**, stored in the action (not the card's original filter).
- `take` moves the card to the picker's team and applies the rules below.

### Rules (all live-editable, stored as `setRules` actions)

| Rule | Options | Default |
|---|---|---|
| Taking a covered card gives | the cover / the real mon underneath / nothing (card burned) | the cover |
| After a pick, the rest of the table | goes to discard / stays | goes to discard |
| A new deal into the table or boosters | clears what was there (to discard) / adds to it | clears |
| Duplicates | never deal a mon twice / allowed | never twice |
| Picks land | face-up for everyone / hidden in the picker's team | face-up |
| Boosters | not paired / paired by position with the pick | not paired |

A rule change applies **from the next action onward**; earlier steps keep the rules they were made under. Clearing the table or boosters **never** touches anyone's team.

Design the rules so adding a new one later is a small, contained change (a rule registry with id, label, options, default, and the hook where the engine consults it).

### History tools

- **Undo** (drop the last action), **Rewind** (truncate the log after any step).
- **Rerun with current rules:** replay the whole log with the current rule set fixed from the start (ignoring `setRules` actions), shown as a preview; "Keep this version" replaces the log with one `setRules` at the start plus the non-rule actions; "Back" discards the preview.
- **Reset whole draft** (same seed) and **New draft, new seed**, both requiring a second tap to confirm, both opening the setup screen.

### Filters

Generations, regions, evolution stage, forms (default-only switch; include Mega/Primal; include Gmax; include other alternate forms; include regional variants with per-region chips Alolan/Galarian/Hisuian/Paldean), Special Pokémon checklist (Regular, Sub-Legendary, Legendary, Mythical, Paradox, Ultra Beasts), type, ability, "filter by a stat" (a specific stat or **any one stat** ≥ N) with an on/off switch, "filter by BST" range with an on/off switch. All fully open by default.

Also port **`whyNot(mon, filter)`**: returns every reason a mon is excluded, including "already dealt and duplicates are off."

### Unit tests (required before UI)

Determinism (same seed + log → identical state, including genders), every action, every rule option, rules applying only forward, rerun, rewind, cover visibility per viewer, pairing by position, pool exhaustion, filters (see regression checklist), and `whyNot`.

### Checkpoint 2

Run the tests, show me the results and a short summary of the engine API. Wait for my OK.

## Phase 3: UI

Match the prototype's layout and flow; improve the visuals freely.

- **Header:** app name, "Viewing as" (Host + each player), "Drafting now" picker, seed, "Focus on cards" toggle (hides both side panels).
- **Left panel:** deal controls always visible at the top (count, destination zone, visibility + player, Roll button, live "N mons match"). Below them, collapsible sections: Pool filters (with a one-line summary of active filters in its header and the "Is it in the pool?" checker at the top), Quick rounds, Rules, Players.
- **Center:** the Table zone prominent at the top, then each player's Team and Boosters, custom zones, a collapsed Discard, and "Add zone."
- **Right panel:** the draft log, with Rewind on every step, notes under steps (e.g. "took the lie: Bellibolt", "paired with Weavile", "only 2 matched"), rule changes highlighted.
- **Cards:** position number badge (1–N within the zone), animated sprite, name, gender symbol (♂/♀, nothing for genderless), Dex number, generation and region, type chips, abilities, six stat bars with values, BST. The Host view also shows badges for visibility and "Covered with X by Y." Face-down cards show a card back with the position number still visible.
- **Card interaction:** click to select and open an action bar that's fixed at the bottom of the screen (so the layout never shifts under the cursor), with Take for the current picker, Move to, Visibility, Cover (by name with autocomplete, or random from current filters), Show to everyone, Unmask (only when covered), Reroll, Discard. **Double-click a card on the Table or in Boosters to take it** for whoever is drafting now.
- **Pass-the-screen curtain:** switching "Viewing as" shows a full-screen "Pass the screen to X, everyone else look away" screen until X taps in.
- **Setup screen:** shown on reset/new draft: choose 2–8 players, name them (defaults "Player 1"… ), Start draft. Names are editable later from the Players section; player count only changes on reset.
- **Quick rounds:** Single-gen round, Stat round (specific stat or any one stat ≥ 130), Two truths and a lie (deal hidden from the picker, then "Show to picker"), Base + booster (3 public, 3 boosters only the picker sees). Each uses the current filters plus its own twist.
- Works at phone width (stack: table first, then controls, then log), keyboard-accessible, respects reduced motion, light and dark themes.

### Checkpoint 3

Let me playtest on my laptop and phone before Phase 4.

## Phase 4: Saving, presets and export

1. **Autosave** the current draft to IndexedDB after every action; reopening the app resumes it. A **draft history** list to reopen, duplicate or delete past drafts.
2. **Export/import a draft** as a JSON file (seed, players, log), so a draft can be shared or archived.
3. **Recipes (saved presets):** a recipe is a named, editable list of rounds; each round is a set of filters plus a sequence of steps (roll N into zone with visibility, show zone, etc.), plus a starting rule set. The four quick rounds become built-in recipes. Players can create, edit, duplicate and delete recipes in a simple form-based editor (no code), and "Save the current draft's setup as a recipe."
4. **Export teams to Showdown:** export each player's team as Showdown species names (using the Showdown IDs from Phase 1) in plain text, plus a JSON file in the format my Showdown fork's draft registry expects (`config/goober-draft.json`: per player username, the list of allowed base→booster pairs, pairing boosters by position when the Boosters rule was "paired"). If that registry format doesn't exist yet in the fork, propose it and stop to ask me.

## Regression checklist (all of these came up in playtesting)

Each needs a test.

1. Clearing the table is one button per zone (not available on Teams), and never removes cards from any Team.
2. Generation chips read "Gen 1"…"Gen 9", with All/None.
3. Hidden information works with one device: switching viewers always goes through the curtain.
4. Every card shows its position number, including face-down cards.
5. Changing filters (e.g. BST 0–500 → 0–800) then rerolling a card draws from the **new** filters.
6. Double-click takes a card for the current picker. The first click must not move the layout under the second click.
7. A new deal clears the previous table and boosters into Discard (rule default), never Teams.
8. Two truths and a lie: cover Mandibuzz with Poochyena, "Show to picker": the picker sees **Poochyena**; Host and the coverer see Mandibuzz with the cover badge. "Unmask" is the only thing that removes the cover.
9. Stat filter: "Any one stat ≥ 130" means at least one stat ≥ 130 (so it always matches at least as many mons as any single stat ≥ 130); the stat filter is off unless its switch is on.
10. Reset/New draft confirm buttons return to their normal label after confirming, after the timeout, or when the other button is tapped.
11. With default (open) filters, SpA ≥ 150 includes Kyogre-Primal, and "Is it in the pool?" explains exclusions (e.g. with Megas off and Legendary unchecked, it lists both reasons).
12. Player count 2–8 on the setup screen; names typed before changing the count are kept.
13. Rule changes apply only to later steps; "Rerun with current rules" replays everything under the new rules without changing the real draft until "Keep this version."

## Working style

- Do the phases in order and stop at each checkpoint.
- Ask me before changing any decision in "Decisions already made" or any rule's semantics; make technical calls yourself and tell me what you chose.
- Small readable modules with comments; I want to add rules and filters myself later.
- Commit after each working milestone with clear messages.
