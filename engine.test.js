import test from "node:test";
import assert from "node:assert/strict";
import { fixture, decide, gates, energy, need } from "./engine.js";
test("D17 boundaries and fallback", () => {
  const s = fixture(),
    d = decide(s);
  assert.equal(d.ranked[0].id, "B2");
  assert.equal(d.n, 4200);
  assert.equal(d.ranked[0].wh, 4332);
  assert.equal(decide(s, 0).reason, "SIM_TIMEOUT");
  for (const w of [4199, 4200])
    assert.equal(
      gates({ ...s.packs[0], override: w }, s.trip, 4200, s.time).length,
      w === 4200 ? 0 : 1,
    );
  assert.throws(() => energy({ ...s.packs[0], soc: 101 }));
  for (const m of [NaN, Infinity, -1, 0]) assert.throws(() => need(m, 50));
  s.trip.load = "Heavy";
  const h = decide(s);
  assert.equal(h.ranked[0].id, "B1");
  assert.deepEqual(h.local[1].reasons, ["SHORT_WH 36"]);
});
test("V2 sensitivity", () => {
  const s = fixture("V2");
  assert.deepEqual(
    decide(s).ranked.map((x) => [x.id, x.served]),
    [
      ["L", 0.75],
      ["S", 0.25],
    ],
  );
  for (const mix of [25, 50])
    assert.equal(decide({ ...s, mix }).ranked[0].id, "S");
  s.packs[1].fault = true;
  assert.equal(decide(s).samples, 0);
});
test("C150 and W1", () => {
  const s = fixture("C150");
  assert.deepEqual(
    decide(s).options[0].legs.map((l) => [l.extra, l.arrive]),
    [
      [350, 43800],
      [750, 50100],
      [650, 54600],
    ],
  );
  s.closed = ["B"];
  assert.equal(decide(s).options.length, 0);
  const w = fixture("W1");
  assert.deepEqual(
    decide(w).options.map((x) => x.minutes),
    [7, 14],
  );
  w.installed = null;
  delete w.packs[0].until;
  assert.equal(decide(w).options.length, 0);
});
test("page 13 assignments", () => {
  const values = [50, 80, 110];
  for (const choose of [Math.max, Math.min]) {
    let total = 0;
    for (const a of values)
      for (const b of values)
        for (const c of values) {
          const stock = [60, 90, 120];
          for (const n of [a, b, c]) {
            const i = stock.indexOf(choose(...stock.filter((x) => x >= n)));
            if (i >= 0) {
              stock.splice(i, 1);
              total++;
            }
          }
        }
    console.log(choose.name, total, "/81 assignments");
    assert.equal(total, choose === Math.max ? 57 : 69);
  }
});
