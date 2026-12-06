// Pure simulation: fixed 120 Hz steps, independent of display refresh rate.
export const STEP = 1 / 120;
export const DISTANCE = 1000;
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function createRace(seed, count = 6, distance = DISTANCE) {
  const random = seededRandom(seed);
  return {
    seed,
    distance,
    time: 0,
    accumulator: 0,
    horses: Array.from({ length: count }, (_, lane) => ({
      lane,
      previousPosition: 0,
      previousSpeed: 0,
      previousBoost: 0,
      position: 0,
      speed: 0,
      finish: null,
      base: 40 + random() * 3,
      phase: random() * Math.PI * 2,
      pace: Array.from({ length: 48 }, () => (random() - 0.5) * 16),
      surges: [5 + random() * 4, 12 + random() * 4, 18 + random() * 3].map(
        (t) => (t * distance) / DISTANCE,
      ),
      boost: 0,
    })),
  };
}
export function advanceRace(race, elapsed) {
  race.accumulator += Math.max(0, elapsed);
  while (race.accumulator + 1e-10 >= STEP) {
    race.accumulator -= STEP;
    for (const h of race.horses) {
      h.previousPosition = h.position;
      h.previousSpeed = h.speed;
      h.previousBoost = h.boost;
      if (h.finish !== null) continue;
      const bucket = Math.min(46, Math.floor(race.time / 1.2));
      const f = Math.min(1, race.time / 1.2 - bucket);
      const smooth = f * f * (3 - 2 * f);
      h.boost = h.surges.reduce((value, start) => {
        const t = (race.time - start) / 1.65;
        return value + (t > 0 && t < 1 ? Math.sin(t * Math.PI) ** 2 : 0);
      }, 0);
      // Final-stretch kick: ramps in per horse from the 80% mark (where the "last
      // 200m" call fires) so it reads as a shared sprint, not a synchronized snap.
      const stretch = Math.min(
        1,
        Math.max(0, (h.position / race.distance - 0.8) / 0.2),
      );
      const sprint = stretch * stretch * (3 - 2 * stretch);
      const target =
        (h.base +
          h.pace[bucket] * (1 - smooth) +
          h.pace[bucket + 1] * smooth +
          Math.sin(race.time * 0.8 + h.phase) * 2 +
          h.boost * 11) *
        (1 + sprint * 0.18);
      h.speed += (target - h.speed) * (1 - Math.exp(-STEP * 2));
      const before = h.position;
      h.position += h.speed * STEP;
      if (h.position >= race.distance) {
        h.finish =
          race.time + (STEP * (race.distance - before)) / (h.position - before);
        h.position = race.distance;
      }
    }
    race.time += STEP;
  }
  return race;
}
export function rankRace(race) {
  return [...race.horses]
    .sort((a, b) => {
      if (a.finish !== null || b.finish !== null)
        return (a.finish ?? Infinity) - (b.finish ?? Infinity);
      return b.position - a.position;
    })
    .map((h) => h.lane);
}
export function randomSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}
export function secureShuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const range = i + 1,
      limit = Math.floor(4294967296 / range) * range;
    let n;
    do {
      n = randomSeed();
    } while (n >= limit);
    const j = n % range;
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Render one fixed step behind the simulation with accumulator interpolation.
// Official finish times and ranks continue to use the unmodified fixed-step state.
export function sampleRace(race) {
  const alpha = Math.max(0, Math.min(1, race.accumulator / STEP));
  const time = Math.max(0, race.time - STEP + race.accumulator);
  const mix = (a, b) => a + (b - a) * alpha;
  return {
    time,
    progress: race.horses.map(
      (h) => mix(h.previousPosition, h.position) / race.distance,
    ),
    speeds: race.horses.map((h) => mix(h.previousSpeed, h.speed)),
    boosts: race.horses.map((h) => mix(h.previousBoost, h.boost)),
    finishes: race.horses.map((h) =>
      h.finish !== null && h.finish <= time ? h.finish : null,
    ),
    running: true,
  };
}
