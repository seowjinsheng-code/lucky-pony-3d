export type HorseState = {
  surges: number[];
  boost: number;
  lane: number;
  previousPosition: number;
  previousSpeed: number;
  previousBoost: number;
  position: number;
  speed: number;
  finish: number | null;
  base: number;
  phase: number;
  pace: number[];
};
export type RaceState = {
  seed: number;
  distance: number;
  time: number;
  accumulator: number;
  horses: HorseState[];
};
export const STEP: number;
export const DISTANCE: number;
export function seededRandom(seed: number): () => number;
export function createRace(
  seed: number,
  count?: number,
  distance?: number,
): RaceState;
export function advanceRace(race: RaceState, elapsed: number): RaceState;
export function rankRace(race: RaceState): number[];
export function randomSeed(): number;
export function secureShuffle<T>(items: T[]): T[];

export function sampleRace(race: RaceState): {
  time: number;
  progress: number[];
  speeds: number[];
  boosts: number[];
  finishes: (number | null)[];
  running: boolean;
};
