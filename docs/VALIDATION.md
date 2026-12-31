# Validation record

Tested locally on macOS arm64, Apple M2 and Node 22.18.0. Clean npm ci, setup, demo reset, dev, production build, start, ESLint, Prettier, engine and lab type checks, eight Node test groups, Chrome rehearsal, both generator presets and benchmark executed. No remote services were needed to serve the built demo.

## Fixture coverage

| Case | Tests | Observed |
|---|---|---|
| D17 | engine.test.js, browser.js | B2 at 4,332 Wh, then B1 at 52 Wh/km. Exact 4,200 passes and 4,199 fails. Receipt persists on retry. |
| V2 | engine.test.js, browser.js | L 0.75 against S 0.25. S wins at 25% and 50%, or after L faults. |
| C150 | engine.test.js, api.test.js, browser.js | 350, 750 and 650 Wh surplus. Confirmed windows, closure rollback, three exchanges, arrival 15:10. Fault during travel releases future packs. Recheck at B uses 1,000 residual Wh and 85 remaining km. |
| W1 | engine.test.js, api.test.js, browser.js | 7 vs 14 minutes, readiness after advancement and no-route escalation after removing ETA and installed pack. |
| Race and recovery | api.test.js, browser.js | One successful hold, one conflict. Restart persistence, stale telemetry, wrong IDs, expiry, duplicate confirmation, failed booking, fault, timeout, offline confirmation blocked, transfer arrival and archive reads. |
| Lab | lab.test.js | Identical external requests across policies, conserved outcome totals, deterministic batches and no pack reuse without charging. |
| Page 13 | engine.test.js | 27 ordered triples, 57/81 largest-first and 69/81 smallest-fit assignments. This measures assignments only. |

Chrome exercised synthetic camera decoding of the generated QR, permission denial, keyboard focus, refresh, mobile role switching, step, archive selection, batch calculation, download, and horizontal overflow checks. Screenshots cover [1440×900](desk.png), [1280×720](laptop.png) and [390×844](mobile.png). Physical camera hardware and other browser engines remain unverified.

## Timing

[Raw data and configuration](results.json) include 100 local D17 POST trip requests after 10 warm-ups at concurrency one. Client round-trip timing includes SQLite writes, 64 scenarios, response transfer and JSON parsing. Nearest-rank p50 was 3.20 ms and p95 was 3.51 ms with zero simulation timeouts. This is a local fixture benchmark. It excludes physical service and the stress data generator.

## Paired evaluation

Seeds 17 through 46, 12 original requests each, 360 journeys per policy. Each run starts with eight packs, 40% dual-fit sampling, 75% specialist demand, 10% fault probability per request, two shared ports and a 60-minute arrival horizon. Cutoff is minute 180. Each planner uses a separate forecast stream. The lab samples four one-arrival futures for D and E, uses a single intermediate station and a zero local waiting allowance in every policy. E adds two minutes of queue and five minutes of detour per planned stop. The live fixtures use the full route graph and the live planner's own scenario counts.

| Policy | Completed | Unserved | In progress | Interrupted | Extra stops | Wait min | Detour min |
|---|---:|---:|---:|---:|---:|---:|---:|
| Random |118|237|5|0|0|0|0|
| Highest charge |118|239|3|0|0|0|0|
| Core |117|237|6|0|0|0|0|
| Core + Verse |117|237|6|0|0|0|0|
| All three |112|228|20|0|16|32|80|

D tied C on completed journeys for all 30 seeds. E tied D for 25 and lost for five. E reduced unserved requests by nine while leaving fourteen more in progress. A planned swap counts toward the same original journey. Usage spread is a synthetic utilization measure. No battery lifetime, financial or field performance claims follow from these results.

## Limits

* Single active synthetic driver, one shared network and a demo role selector. No real authentication, physical interlocks, live road data, GPS, cloud deployment or trained ML. Hindi covers selected driver messages.
* Travel updates location and residual energy at graph nodes. A fault during travel releases future windows and the system recomputes on reaching the next node. No mid-road tracking or turn-by-turn recovery.
* Simplified charger scheduling, scripted fixture demand and synthetic consumption. The standalone stress generator does not load a 100,000-request production API. Snapshot and retry tables grow with use. No multi-host load testing.
* Simulation is synchronous on the local API with a deadline checked between bounded scenarios. The comparison lab runs separately in the browser. Strict version conflicts can occur as the real-time clock ticks. Use the paused clock for predictable demonstrations.
