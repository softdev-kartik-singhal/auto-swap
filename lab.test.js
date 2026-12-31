import test from "node:test";
import assert from "node:assert/strict";
import { run, defaults, batch } from "./lab.js";
test("paired demand, no reuse without charge, conserved journeys", () => {
  for (let seed = 1; seed <= 30; seed++) {
    const rows = run({ ...defaults, seed, ports: 0 });
    const stream = (x) =>
      x.journeys.map(({ min, actual, fault, m, family }) => [
        min,
        actual,
        fault,
        m,
        family,
      ]);
    for (const x of rows) {
      assert.deepEqual(stream(x), stream(rows[0]));
      const ids = x.journeys.flatMap((j) => j.ids);
      assert.equal(ids.length, new Set(ids).size);
      const r = x.result;
      assert.equal(
        r.completed + r.interrupted + r.inProgress + r.unserved,
        defaults.arrivals,
      );
    }
  }
  assert.deepEqual(batch(defaults), batch(defaults));
});
