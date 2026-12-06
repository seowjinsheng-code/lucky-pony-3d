// +X is forward. In stance, the grounded hoof travels FRONT -> BACK
// relative to the torso; in swing it lifts and returns BACK -> FRONT.
export function hoofCycle(cycle, front = true, bounce = 0, shape = {}) {
  const q = ((cycle % 1) + 1) % 1;
  const duty = shape.duty ?? 0.36,
    stride = shape.stride ?? 0.62,
    lift = shape.lift ?? 0.72;
  const planted = q < duty;
  const f = planted ? q / duty : (q - duty) / (1 - duty);
  const x = planted
    ? stride - f * 2 * stride
    : (() => {
        const m = (-2 * stride * (1 - duty)) / duty;
        const f2 = f * f,
          f3 = f2 * f;
        return (
          (2 * f3 - 3 * f2 + 1) * -stride +
          (f3 - 2 * f2 + f) * m +
          (-2 * f3 + 3 * f2) * stride +
          (f3 - f2) * m
        );
      })();
  const y =
    -(shape.ground ?? 1.52) -
    bounce +
    (planted ? 0 : Math.pow(Math.sin(f * Math.PI), 1.7) * lift);
  const a = 0.93,
    b = 0.87;
  const knee =
    (front ? -1 : 1) *
    Math.acos(
      Math.max(-1, Math.min(1, (x * x + y * y - a * a - b * b) / (2 * a * b))),
    );
  const hip =
    Math.atan2(x, -y) - Math.atan2(b * Math.sin(knee), a + b * Math.cos(knee));
  return { hip, knee, x, y, planted };
}

// Hind leg: femur (hip -> forward stifle), tibia (stifle -> backward hock),
// cannon (hock -> hoof). The hoof target is shared; the joint topology is not.
export function hindCycle(cycle, bounce = 0, shape = {}) {
  const target = hoofCycle(cycle, true, bounce, shape);
  const hip = 0.55 + 0.3 * Math.max(-1, Math.min(1, target.x / 0.7));
  const femur = 0.63,
    tibia = 0.72,
    cannon = 0.7;
  const stifleX = Math.sin(hip) * femur,
    stifleY = -Math.cos(hip) * femur;
  const dx = target.x - stifleX,
    dy = target.y - stifleY;
  const hock = Math.acos(
    Math.max(
      -1,
      Math.min(
        1,
        (dx * dx + dy * dy - tibia * tibia - cannon * cannon) /
          (2 * tibia * cannon),
      ),
    ),
  );
  const shin =
    Math.atan2(dx, -dy) -
    Math.atan2(cannon * Math.sin(hock), tibia + cannon * Math.cos(hock));
  return { ...target, hip, knee: shin - hip, hock, stifleX, stifleY };
}
