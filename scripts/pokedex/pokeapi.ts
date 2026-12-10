/**
 * PokéAPI download, via its GraphQL endpoint (v1beta2).
 *
 * Why GraphQL: one paged query returns pokémon, species, stats, types,
 * abilities, forms and sprite URLs together. The REST API would need ~3,000
 * calls (pokemon + species + forms), and the static `api-data` repo is a
 * multi-hundred-MB clone. Here it's ~10 requests, each cached on disk.
 *
 * Sprite JSON is trimmed server-side with jsonb `path` arguments, so we only
 * download the sprite sets we use (Showdown GIFs, BW animated, HOME, artwork).
 */
import { cachedJson, fetchJson } from './cache.ts';

const ENDPOINT = 'https://graphql.pokeapi.co/v1beta2';
const PAGE = 150;

/** A sprite set as PokéAPI stores it: front/back × default/female/shiny. */
export interface SpriteSet {
  front_default?: string | null;
  front_female?: string | null;
  front_shiny?: string | null;
  front_shiny_female?: string | null;
}

export interface ApiForm {
  id: number;
  name: string; // e.g. "arceus-fire", "kyogre-primal"
  form_name: string; // e.g. "fire", "" for the plain form
  is_default: boolean;
  is_battle_only: boolean;
  is_mega: boolean;
  versiongroup: { generation_id: number } | null;
  pokemonformtypes: { slot: number; type: { name: string } }[];
  pokemonformsprites: { sd: SpriteSet | null; home: SpriteSet | null; art: SpriteSet | null; fd: string | null }[];
}

export interface ApiPokemon {
  id: number;
  name: string; // e.g. "dugtrio-alola"
  is_default: boolean;
  pokemon_species_id: number;
  pokemonspecy: {
    id: number;
    name: string;
    gender_rate: number; // eighths female, -1 genderless
    is_legendary: boolean;
    is_mythical: boolean;
    generation_id: number;
    evolves_from_species_id: number | null;
    evolution_chain_id: number | null;
  };
  pokemonstats: { base_stat: number; stat: { name: string } }[];
  pokemontypes: { slot: number; type: { name: string } }[];
  pokemonabilities: {
    slot: number;
    is_hidden: boolean;
    ability: { name: string; abilitynames: { name: string }[] };
  }[];
  pokemonsprites: { sd: SpriteSet | null; bw: SpriteSet | null; home: SpriteSet | null; art: SpriteSet | null }[];
  pokemonforms: ApiForm[];
}

const POKEMON_FIELDS = `
  id name is_default pokemon_species_id
  pokemonspecy { id name gender_rate is_legendary is_mythical generation_id evolves_from_species_id evolution_chain_id }
  pokemonstats { base_stat stat { name } }
  pokemontypes { slot type { name } }
  pokemonabilities { slot is_hidden ability { name abilitynames(where: {language_id: {_eq: 9}}) { name } } }
  pokemonsprites {
    sd: sprites(path: "other.showdown")
    bw: sprites(path: "versions.generation-v.black-white.animated")
    home: sprites(path: "other.home")
    art: sprites(path: "other.official-artwork")
  }
  pokemonforms(order_by: {id: asc}) {
    id name form_name is_default is_battle_only is_mega
    versiongroup { generation_id }
    pokemonformtypes { slot type { name } }
    pokemonformsprites {
      sd: sprites(path: "other.showdown")
      home: sprites(path: "other.home")
      art: sprites(path: "other.official-artwork")
      fd: sprites(path: "front_default")
    }
  }`;

async function gql<T>(query: string): Promise<T> {
  const res = (await fetchJson(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query }),
  })) as { data?: T; errors?: unknown };
  if (res.errors || !res.data) throw new Error('GraphQL error: ' + JSON.stringify(res.errors));
  return res.data;
}

/** Every PokéAPI `pokemon` row (species defaults + varieties), with forms. */
export async function loadAllPokemon(): Promise<ApiPokemon[]> {
  const { pokemon_aggregate } = await cachedJson('pokeapi/count', () =>
    gql<{ pokemon_aggregate: { aggregate: { count: number } } }>(
      '{ pokemon_aggregate { aggregate { count } } }',
    ),
  );
  const total = pokemon_aggregate.aggregate.count;

  const all: ApiPokemon[] = [];
  for (let offset = 0; offset < total; offset += PAGE) {
    const page = await cachedJson(`pokeapi/pokemon-${String(offset).padStart(5, '0')}`, () =>
      gql<{ pokemon: ApiPokemon[] }>(
        `{ pokemon(order_by: {id: asc}, limit: ${PAGE}, offset: ${offset}) { ${POKEMON_FIELDS} } }`,
      ),
    );
    all.push(...page.pokemon);
  }
  if (all.length !== total) throw new Error(`Expected ${total} pokémon, got ${all.length}`);
  return all;
}
