# SwapSense

A local simulation of EV battery exchange in Gwalior. The operator can explain a choice, reserve a pack and complete a handover. Drivers see the same reservation. Operations can approve a transfer and judges can replay alternative allocations.

![Operator desk](docs/desk.png)

## Run locally

Use Node 22.18 or newer with npm. From the repository root run

```sh
npm ci
npm run setup
npm run build
npm start
```

Open [the operator desk](http://127.0.0.1:4173). The first start seeds D17 at 10:00 IST. Setup is idempotent. Node 22 may print an experimental SQLite warning. Keep the terminal open. Use Ctrl+C to stop. For development, npm run dev rebuilds once and starts the same server.

Use **Demo → D17** to confirm a reset, or run `npm run demo:reset` from the same directory. This replaces active synthetic records. Archived snapshots and idempotency history remain. Use a new DB filename for a completely separate rehearsal. The process reads environment variables directly. See [.env.example](.env.example) for defaults. DEMO=0 disables fixture, station, clock and injection controls. The role selector only simulates permissions. Keep this loopback service private.

[Three-minute walkthrough](docs/DEMO.md) · [HTTP contract](docs/API.md) · [Measurements and caveats](docs/VALIDATION.md)

## How it works

```text
React / ZXing / local CSS   ── HTTP ──> Node HTTP service
      │                                    │
      │                           versioned SQLite transaction
      │                             │                  │
      └─ isolated replay lab        Core ── many ──> SwapVerse
                                     └──── none ──> SwapChain
```

The project uses JavaScript, JSX and esbuild. The TypeScript compiler checks the shared engine and lab modules. Node's built-in HTTP server and SQLite keep the runtime small and independent of cloud services. SQLite stores one active station network as a JSON aggregate, with separate immutable snapshots and idempotency responses. The server initializes schema version 1, uses BEGIN IMMEDIATE and checks the snapshot version on writes. A single writer owns inventory across all three stations. The UI polls every 1.5 seconds. React, icons, QR scanner and fonts work locally after installation.

* **Core** uses integer metres, Wh and seconds from simulated IST midnight. Demand rounds up after multiplying distance by Wh/km and 1.20. The rate uses up to 150 recent completed observations by family and load, with a 50 Wh/km fallback below five observations. B2 uses rated energy times integer charge, health and delivery percentages, rounded down once. Other named packs use authoritative synthetic usable Wh. Readings older than 120 seconds fail. Slot telemetry refreshes on clock ticks unless frozen.
* **Verse** uses the same generated stream per candidate. D17 includes a scripted 5,250 Wh future request alongside samples from 14 prior simulated days. V2 enumerates four weighted futures. Served count, queue minutes, energy and ID break ties in that order. The planner checks a 250 ms deadline between bounded branches. A timeout discards partial scores. One versioned response is cached in memory. Forecast streams are shared within a decision.
* **Chain** enumerates up to two intermediate stops on invented directed roads. Open hours are 08:00–20:00. C150 travels at 30 km/h. W1 treats B as a detour, subtracting common service time. A quote carries no guarantee until accepted. Future packs become exclusive at booking. Check-in during the ten-minute window creates a 120-second handover hold. Charging estimates never create reservations.
* **Experiments** run on copies in the browser or Node. The live network uses one charger per station and a simplified 6 kW model after two minutes of inspection. The lab has configurable shared ports and a finite journey deadline. Its usage spread is the difference between maximum and minimum discharged Wh divided by each pack's rated Wh.

## Verify and reproduce

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
npm run benchmark
npm run generate
SEED=17 npm run generate -- --stress
```

Chrome is the default Playwright channel. If needed, run `npx playwright install chromium` then `CHROME=chromium npm run test:e2e`. Tests use temporary SQLite files and local ports. Browser tests regenerate screenshots. Benchmark writes docs/results.json. The standalone generator overwrites ignored synthetic.json. Its stress preset creates 25 stations, 2,000 drivers, 1,000 packs and 100,000 requests. It is separate from the small live seed.

## Troubleshooting

If the port is busy, stop the earlier server or use `PORT=4200 npm start`. For missing assets rerun the build. If camera access is denied, type the displayed ID or use Sample. A stale version returns a conflict and refreshes state. Recheck the receipt before repeating any interrupted exchange. Pause real time during the pitch for stable timing. In case of a database problem use `DB=rehearsal.sqlite npm start` to preserve the original file.
