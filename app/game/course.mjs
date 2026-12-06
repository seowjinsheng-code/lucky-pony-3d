// Stadium oval: two 80-unit straights joined by semicircles. +X is forward
// on the home straight. Distances are arc lengths, never angles.
export const laneRadius = (lane) => 19.25 + lane * 3.5;
export const lapLength = (radius) => 160 + Math.PI * 2 * radius;
export const COURSE_DISTANCE = lapLength(laneRadius(0));
export function trackPoint(distance, radius = 28) {
  const length = lapLength(radius);
  const s = ((distance % length) + length) % length;
  if (s < 80) return { x: 20 + s, z: radius, yaw: 0, curvature: 0 };
  if (s < 80 + Math.PI * radius) {
    const a = (s - 80) / radius;
    return {
      x: 100 + radius * Math.sin(a),
      z: radius * Math.cos(a),
      yaw: a,
      curvature: 1 / radius,
    };
  }
  if (s < 160 + Math.PI * radius)
    return {
      x: 100 - (s - 80 - Math.PI * radius),
      z: -radius,
      yaw: Math.PI,
      curvature: 0,
    };
  const a = (s - 160 - Math.PI * radius) / radius;
  return {
    x: 20 - radius * Math.sin(a),
    z: -radius * Math.cos(a),
    yaw: Math.PI + a,
    curvature: 1 / radius,
  };
}
// One shared barrier line. The virtual event simulation uses normalized course
// progress (no fixed draw advantage); outside paths receive smooth geometric
// compensation through bends. This is an arcade fairness rule, not race physics.
export const WORLD_PER_METRE = lapLength(28) / 1200;
export function startPoint(distance = 1000) {
  return trackPoint(40 - distance * WORLD_PER_METRE, 28);
}
// Six-abreast spacing (3.5 units) is the comfortable width; larger fields
// squeeze proportionally so everyone still fits inside the painted lane band.
export function laneCenter(count = 6) {
  return Math.max(1, count - 1) / 2;
}
export function laneSpacing(count = 6) {
  return Math.min(3.5, 9 / laneCenter(count));
}
export function racePoint(progress, lane, runout = 0, distance = 1000, count = 6) {
  const p = trackPoint(
    40 -
      distance * WORLD_PER_METRE +
      progress * distance * WORLD_PER_METRE +
      runout,
    28,
  );
  const gather =
    1 - 0.42 * Math.min(1, Math.max(0, (progress * distance) / 120));
  const offset = (lane - laneCenter(count)) * laneSpacing(count) * gather;
  return {
    ...p,
    x: p.x + Math.sin(p.yaw) * offset - 2.62 * Math.cos(p.yaw),
    z: p.z + Math.cos(p.yaw) * offset + 2.62 * Math.sin(p.yaw),
  };
}
