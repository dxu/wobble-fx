// A repeatable stream of random numbers from 0 to 1. The same seed always makes the same ones. This is Mulberry32 by
// Tommy Ettinger, which is in the public domain.
export function genDice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
