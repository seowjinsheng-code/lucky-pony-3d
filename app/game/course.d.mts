export const COURSE_DISTANCE: number;
export function laneRadius(lane: number): number;
export function lapLength(radius: number): number;
export type TrackPoint = {
  x: number;
  z: number;
  yaw: number;
  curvature: number;
};
export function trackPoint(distance: number, radius?: number): TrackPoint;
export function laneCenter(count?: number): number;
export function laneSpacing(count?: number): number;
export function racePoint(
  progress: number,
  lane: number,
  runout?: number,
  distance?: number,
  count?: number,
): TrackPoint;

export const WORLD_PER_METRE: number;
export function startPoint(distance?: number): TrackPoint;
