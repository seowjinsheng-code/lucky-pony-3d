export const GALLOP_OFFSETS: number[];
export const STRIDE: number;
export const STANCE: number;
export function advanceStride(cycle: number, travelled: number): number;
export function broadcastTarget(
  progress: number[],
  distance: number,
): { x: number; z: number; yaw: number; curvature: number };
