import { racePoint, laneCenter } from "./course.mjs";

export const GALLOP_OFFSETS = [0.6, 0.73, 0, 0.13];
export const STRIDE = 0.64;
export const STANCE = 0.36;

// Feet advance from this horse's travelled distance, not a filtered frame delta.
export function advanceStride(cycle, travelled) {
  return cycle + (Math.max(0, travelled) * STANCE) / (2 * STRIDE);
}

// Broadcast follows the middle of the field, never the identity of the leader.
// Fixed framing avoids zoom pulses whenever one horse surges or loses ground.
export function broadcastTarget(progress, distance) {
  const sorted = [...progress].sort((a, b) => a - b);
  const middle =
    (sorted[Math.floor((sorted.length - 1) / 2)] +
      sorted[Math.ceil((sorted.length - 1) / 2)]) /
    2;
  const count = progress.length;
  return racePoint(middle, laneCenter(count), 0, distance, count);
}
