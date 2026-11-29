// Seeded random numbers (mulberry32) so every staged scene and every
// simulation run is reproducible from its seed. Nothing in the game uses
// Math.random during play; all chance comes through here.
export function makeRng(seed = 0x9e3779b9) {
  let state = (Number(seed) >>> 0) || 0x9e3779b9;

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  return {
    next,
    range(min, max) {
      return min + (max - min) * next();
    },
    int(min, max) {
      return Math.floor(next() * (max - min + 1)) + min;
    },
    pick(list) {
      return list.length ? list[Math.floor(next() * list.length)] : undefined;
    },
    chance(p) {
      return next() < p;
    },
  };
}
