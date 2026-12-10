/**
 * Disk cache + throttle for every network request the Pokédex build makes.
 *
 * PokéAPI fair-use policy: cache everything, never refetch what's cached,
 * and don't hammer the server. Every response is stored under `.cache/`
 * keyed by a readable name; delete a file (or the whole folder) to force a
 * refetch, e.g. when new Pokémon are released.
 */
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const CACHE_DIR = join(process.cwd(), '.cache');

/** Minimum gap between two live requests, in ms. */
const THROTTLE_MS = 1500;
let lastRequest = 0;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Number of live (uncached) requests made during this run, for the report. */
export let liveRequests = 0;

/**
 * Return the cached JSON at `.cache/<key>.json`, or run `fetcher` (throttled),
 * store its result and return it.
 */
export async function cachedJson<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const file = join(CACHE_DIR, `${key}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as T;

  const wait = lastRequest + THROTTLE_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequest = Date.now();
  liveRequests++;

  const data = await fetcher();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data));
  return data;
}

/** fetch() that throws on HTTP errors, with a couple of retries for flaky networks. */
export async function fetchJson(url: string, init?: RequestInit): Promise<unknown> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        headers: { 'user-agent': 'pokedraft-build-script', ...(init?.headers ?? {}) },
      });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
      return await res.json();
    } catch (err) {
      lastErr = err;
      await sleep(3000 * (attempt + 1));
    }
  }
  throw lastErr;
}
