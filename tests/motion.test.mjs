import test from "node:test";
import assert from "node:assert/strict";
import {
  createRace,
  advanceRace,
  sampleRace,
  STEP,
} from "../app/game/engine.mjs";
import {
  advanceStride,
  broadcastTarget,
  GALLOP_OFFSETS,
} from "../app/game/motion.mjs";
import { hoofCycle } from "../app/game/gait.mjs";

test("one horse surging cannot change the other five sampled poses", () => {
  const baseline = createRace(62),
    surging = createRace(62);
  surging.horses[0].base += 18;
  const cyclesA = Array(6).fill(0),
    cyclesB = Array(6).fill(0),
    lastA = Array(6).fill(0),
    lastB = Array(6).fill(0);
  for (let n = 0; n < 1000; n++) {
    const dt = n % 80 === 0 ? 0.09 : 1 / 144;
    advanceRace(baseline, dt);
    advanceRace(surging, dt);
    const a = sampleRace(baseline),
      b = sampleRace(surging);
    for (let i = 0; i < 6; i++) {
      cyclesA[i] = advanceStride(cyclesA[i], a.progress[i] - lastA[i]);
      cyclesB[i] = advanceStride(cyclesB[i], b.progress[i] - lastB[i]);
      lastA[i] = a.progress[i];
      lastB[i] = b.progress[i];
      if (i) {
        assert.equal(a.progress[i], b.progress[i]);
        assert.equal(a.speeds[i], b.speeds[i]);
        assert.equal(cyclesA[i], cyclesB[i]);
      }
    }
  }
  assert.notEqual(lastA[0], lastB[0]);
});
test("fixed-step interpolation keeps 240 Hz visual samples advancing between ticks", () => {
  const r = createRace(3);
  advanceRace(r, 2);
  let last = sampleRace(r);
  for (let i = 0; i < 100; i++) {
    advanceRace(r, 1 / 240);
    const next = sampleRace(r);
    assert.ok(next.time > last.time);
    assert.ok(next.progress[0] > last.progress[0]);
    assert.ok(r.time - next.time <= STEP + 1e-9);
    last = next;
  }
  const frozen = sampleRace(r);
  advanceRace(r, 0);
  assert.deepEqual(sampleRace(r), frozen);
});
test("stride phase depends on distance even with 30/60/144 Hz and a hitch", () => {
  for (const fps of [30, 60, 144]) {
    let cycle = 0.17;
    for (let i = 0; i < fps * 3; i++)
      cycle = advanceStride(cycle, 12 / (fps * 3));
    assert.ok(Math.abs(cycle - advanceStride(0.17, 12)) < 1e-10);
    assert.equal(advanceStride(cycle, 0), cycle);
  }
});
test("leader identity changes or isolated front surge do not redirect the broadcast camera", () => {
  const a = [0.52, 0.53, 0.49, 0.5, 0.48, 0.47],
    b = [0.6, 0.53, 0.49, 0.5, 0.48, 0.47];
  assert.deepEqual(broadcastTarget(a, 1000), broadcastTarget(b, 1000));
  assert.deepEqual(
    broadcastTarget(a, 1000),
    broadcastTarget([a[1], a[0], ...a.slice(2)], 1000),
  );
});
test("reference gallop preserves the contact order and a short all-hooves suspension", () => {
  let air = 0;
  for (let i = 0; i < 120; i++)
    if (GALLOP_OFFSETS.every((o) => !hoofCycle(i / 120 + o).planted)) air++;
  assert.ok(air >= 8 && air <= 22);
});
