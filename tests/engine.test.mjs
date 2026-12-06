import test from "node:test";
import assert from "node:assert/strict";
import {
  createRace,
  advanceRace,
  rankRace,
  DISTANCE,
  secureShuffle,
} from "../app/game/engine.mjs";
function finish(seed, dt = 1 / 60) {
  const race = createRace(seed);
  while (race.time < 40 && race.horses.some((h) => h.finish === null))
    advanceRace(race, dt);
  return race;
}
test("all six finish with a positive interpolated time and stable positions", () => {
  for (let seed = 1; seed <= 50; seed++) {
    const r = finish(seed);
    assert.ok(r.horses.every((h) => h.finish > 20 && h.finish < 35));
    assert.ok(r.horses.every((h) => h.position === DISTANCE));
    const order = rankRace(r);
    assert.equal(new Set(order).size, 6);
    for (let i = 1; i < 6; i++)
      assert.ok(r.horses[order[i]].finish >= r.horses[order[i - 1]].finish);
  }
});
test("30, 60 and 144 FPS produce identical finishing order and times", () => {
  for (const seed of [1, 17, 34567, 4294967295]) {
    const baseline = finish(seed, 1 / 30);
    for (const dt of [1 / 60, 1 / 144]) {
      const r = finish(seed, dt);
      assert.deepEqual(rankRace(r), rankRace(baseline));
      r.horses.forEach((h, i) =>
        assert.ok(Math.abs(h.finish - baseline.horses[i].finish) < 1e-9),
      );
    }
  }
});
test("pause introduces no time and replay preserves race", () => {
  const a = createRace(42),
    b = createRace(42);
  advanceRace(a, 10);
  advanceRace(a, 0);
  advanceRace(a, 15);
  advanceRace(b, 25);
  assert.deepEqual(a.horses, b.horses);
});
test("speed remains forward and each frame moves continuously", () => {
  const r = createRace(71);
  for (let i = 0; i < 4000; i++) {
    const old = r.horses.map((h) => h.position);
    advanceRace(r, 1 / 120);
    r.horses.forEach((h, j) => {
      assert.ok(h.position >= old[j]);
      assert.ok(h.position - old[j] < 0.6);
    });
  }
});
test("no lane is structurally favored across 1200 seeded races", () => {
  const wins = Array(6).fill(0);
  for (let seed = 0; seed < 1200; seed++)
    wins[rankRace(finish(seed, 0.1))[0]]++;
  for (const n of wins) assert.ok(n > 140 && n < 270, JSON.stringify(wins));
});
test("draw preserves all identities and selects six without duplicates", () => {
  const list = Array.from({ length: 34 }, (_, i) => ({ id: i }));
  for (let i = 0; i < 100; i++) {
    const draw = secureShuffle(list);
    assert.equal(new Set(draw.map((x) => x.id)).size, 34);
    assert.equal(new Set(draw.slice(0, 6).map((x) => x.id)).size, 6);
  }
  assert.equal(list[0].id, 0);
});
import { hoofCycle, hindCycle } from "../app/game/gait.mjs";
test("grounded hooves travel backward and airborne hooves recover forward", () => {
  for (let i = 0; i < 35; i++) {
    const a = hoofCycle(i / 100),
      b = hoofCycle((i + 1) / 100);
    assert.ok(a.planted);
    assert.ok(b.x < a.x);
    assert.equal(a.y, b.y);
  }
  assert.ok(hoofCycle(0.7).y > hoofCycle(0.1).y + 0.5);
  assert.ok(hoofCycle(0.85).x > hoofCycle(0.6).x);
});
test("hind legs keep stifles forward and solve a three-segment hoof target", () => {
  for (let i = 0; i < 100; i++) {
    const g = hindCycle(i / 100);
    assert.ok(g.stifleX > 0);
    const shin = g.hip + g.knee;
    const cannon = shin + g.hock;
    const x =
      0.63 * Math.sin(g.hip) + 0.72 * Math.sin(shin) + 0.7 * Math.sin(cannon);
    const y =
      -0.63 * Math.cos(g.hip) - 0.72 * Math.cos(shin) - 0.7 * Math.cos(cannon);
    assert.ok(Math.abs(x - g.x) < 1e-7);
    assert.ok(Math.abs(y - g.y) < 1e-7);
    assert.ok(g.knee < 0, "stifle bends backward from forward femur");
    assert.ok(g.hock > 0, "hock reverses bend into cannon");
  }
});
test("gallop contact sequence includes suspension with all four hooves airborne", () => {
  let suspended = 0;
  for (let i = 0; i < 100; i++) {
    if (
      [0.6, 0.73, 0, 0.13].every(
        (offset) => !hoofCycle(i / 100 + offset).planted,
      )
    )
      suspended++;
  }
  assert.ok(suspended >= 8 && suspended <= 18);
});

import {
  lapLength,
  laneRadius,
  racePoint,
  trackPoint,
} from "../app/game/course.mjs";
test("oval closes with continuous position and tangent at all joins", () => {
  for (let lane = 0; lane < 6; lane++) {
    const r = laneRadius(lane),
      length = lapLength(r);
    for (const join of [0, 80, 80 + Math.PI * r, 160 + Math.PI * r, length]) {
      const a = trackPoint(join - 1e-5, r),
        b = trackPoint(join + 1e-5, r);
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.000021);
      assert.ok(Math.abs(Math.sin(a.yaw - b.yaw)) < 0.000002);
    }
  }
});
test("shared starting barriers align all muzzles and each distance ends at the common finish", () => {
  for (const distance of [1000, 1200, 1600, 2400]) {
    const base = racePoint(0, 0, 0, distance);
    for (let lane = 0; lane < 6; lane++) {
      const p = racePoint(0, lane, 0, distance),
        f = racePoint(1, lane, 0, distance);
      assert.ok(
        Math.abs(
          (p.x - base.x) * Math.cos(p.yaw) - (p.z - base.z) * Math.sin(p.yaw),
        ) < 1e-8,
      );
      assert.ok(Math.abs(f.x + 2.62 - 60) < 1e-8);
      assert.equal(f.yaw, 0);
      let prev = p;
      for (let i = 1; i <= 1000; i++) {
        const q = racePoint(i / 1000, lane, 0, distance);
        assert.ok(Math.hypot(q.x - prev.x, q.z - prev.z) < 1);
        prev = q;
      }
    }
  }
});
test("every selected distance completes without changing seeded fairness by draw", () => {
  for (const distance of [1000, 1200, 1600, 2400]) {
    const r = createRace(54, 6, distance);
    while (r.time < 90 && r.horses.some((h) => h.finish === null))
      advanceRace(r, 0.1);
    assert.ok(r.horses.every((h) => h.position === distance && h.finish > 0));
  }
});
test("trot and extended gallop preserve finite anatomically directed hind joints", () => {
  for (const shape of [
    { duty: 0.46, stride: 0.55, lift: 0.48 },
    { duty: 0.34, stride: 0.7, lift: 0.73 },
  ])
    for (let i = 0; i < 100; i++) {
      const g = hindCycle(i / 100, 0.14, shape);
      assert.ok(g.knee < 0 && g.hock > 0 && g.stifleX > 0);
      assert.ok(Number.isFinite(g.hip));
    }
});

test("extended strides remain reachable throughout takeoff and landing", () => {
  for (const front of [true, false])
    for (let i = 0; i < 500; i++) {
      const shape = {
        ground: front ? 1.44 : 1.55,
        duty: 0.34,
        stride: 0.64,
        lift: 0.73,
      };
      const g = front
        ? hoofCycle(i / 500, true, 0.1, shape)
        : hindCycle(i / 500, 0.1, shape);
      const x = front
        ? 0.93 * Math.sin(g.hip) + 0.87 * Math.sin(g.hip + g.knee)
        : 0.63 * Math.sin(g.hip) +
          0.72 * Math.sin(g.hip + g.knee) +
          0.7 * Math.sin(g.hip + g.knee + g.hock);
      const y = front
        ? -0.93 * Math.cos(g.hip) - 0.87 * Math.cos(g.hip + g.knee)
        : -0.63 * Math.cos(g.hip) -
          0.72 * Math.cos(g.hip + g.knee) -
          0.7 * Math.cos(g.hip + g.knee + g.hock);
      assert.ok(
        Math.hypot(x - g.x, y - g.y) < 1e-7,
        "no locked joint or unreachable hoof",
      );
    }
});
test("hoof horizontal velocity stays continuous at toe-off and touchdown", () => {
  const e = 1e-6;
  for (const q of [0, 0.36]) {
    const a = hoofCycle(q - e),
      b = hoofCycle(q),
      c = hoofCycle(q + e);
    assert.ok(Math.abs((b.x - a.x) / e - (c.x - b.x) / e) < 0.001);
  }
});
