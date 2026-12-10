/**
 * Read-only lookup over the Pokédex entries. The engine never imports the
 * JSON itself: callers load it (fetch in the app, fs in tests) and pass a Dex
 * in, which keeps the engine framework- and environment-free.
 */
import type { PokedexEntry } from '../data/pokedex.ts';
import type { Mon, MonId } from './types.ts';

export class Dex {
  /** In Pokédex order. Pool draws depend on this order, so never re-sort it. */
  readonly entries: readonly Mon[];
  private readonly byId = new Map<MonId, Mon>();
  private readonly byName = new Map<string, Mon>();

  constructor(entries: readonly PokedexEntry[]) {
    this.entries = entries;
    for (const m of entries) {
      this.byId.set(m.id, m);
      this.byName.set(m.name.toLowerCase(), m);
    }
  }

  /** Entry by Showdown ID. Throws for unknown IDs (a corrupt log or stale Pokédex). */
  get(id: MonId): Mon {
    const m = this.byId.get(id);
    if (!m) throw new Error(`Unknown Pokémon id "${id}"`);
    return m;
  }

  has(id: MonId): boolean {
    return this.byId.has(id);
  }

  /** Case-insensitive lookup by display name ("kyogre-primal" finds Kyogre-Primal). */
  findByName(name: string): Mon | undefined {
    return this.byName.get(name.trim().toLowerCase());
  }

  /** Every type and ability, sorted, for filter dropdowns. */
  allTypes(): string[] {
    return [...new Set(this.entries.flatMap((m) => m.types))].sort();
  }

  allAbilities(): string[] {
    return [...new Set(this.entries.flatMap((m) => m.abilities))].sort();
  }
}
