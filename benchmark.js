import { harness } from "./harness.js";
import { cpus, platform, arch } from "node:os";
import { writeFileSync } from "node:fs";
import { defaults, batch } from "./lab.js";
await harness(async ({ read, post }) => {
  let state = await read(),
    timeouts = 0;
  const samples = [];
  for (let i = -10; i < 100; i++) {
    const start = performance.now();
    state = await post(state, "trip", state.trip);
    if (state.status !== 200) throw Error("Benchmark failed");
    if (i >= 0) {
      samples.push(performance.now() - start);
      if (state.decision.reason === "SIM_TIMEOUT") timeouts++;
    }
  }
  samples.sort((a, b) => a - b);
  const timing = {
    cpu: cpus()[0].model,
    platform: platform(),
    arch: arch(),
    node: process.version,
    concurrency: 1,
    warmup: 10,
    count: samples.length,
    p50: samples[49],
    p95: samples[94],
    timeouts,
  };
  console.log(timing);
  const results = batch(defaults);
  const summary = results.rows[0].map((r, i) =>
    Object.fromEntries(
      Object.keys(r)
        .filter((k) => k !== "policy")
        .map((k) => [k, results.rows.reduce((n, row) => n + row[i][k], 0)]),
    ),
  );
  console.table(summary);
  for (const delta of results.deltas)
    console.log({
      wins: delta.filter((x) => x > 0).length,
      ties: delta.filter((x) => !x).length,
      losses: delta.filter((x) => x < 0).length,
    });
  writeFileSync(
    "docs/results.json",
    JSON.stringify({ timing, samples, summary, ...results }, null, 2),
  );
});
