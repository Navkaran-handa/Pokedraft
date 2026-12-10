/**
 * Seeded randomness. Same algorithms as the prototype, so a seed + log
 * gives the same draft there and here.
 */

/** mulberry32: a tiny, fast seeded PRNG. Returns a function giving floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a string hash (32-bit). */
export function hashString(s: string): number {
  let h = 2166136261;
  for (const ch of s) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h;
}

/** A random seed for a brand-new draft (not reproducible, by design). */
export function freshSeed(): number {
  return Math.floor(Math.random() * 1e8);
}
