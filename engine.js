export function need(m, r) {
  if (
    !Number.isSafeInteger(m) ||
    m <= 0 ||
    m > 1000000 ||
    !Number.isInteger(r) ||
    r <= 0 ||
    r > 1000
  )
    throw Error("Check trip distance and rate");
  return Math.ceil((m * r * 120) / 100000);
}
export function energy(p) {
  if (
    ![p.soc, p.health, p.delivery].every(
      (x) => Number.isInteger(x) && x >= 0 && x <= 100,
    ) ||
    !Number.isInteger(p.rated) ||
    p.rated <= 0 ||
    p.rated > 100000
  )
    throw Error("Invalid telemetry");
  const w =
    p.override === undefined
      ? Math.floor((p.rated * p.soc * p.health * p.delivery) / 1e6)
      : p.override;
  if (!Number.isInteger(w) || w < 0 || w > p.rated)
    throw Error("Invalid usable Wh");
  return w;
}
export function gates(p, t, n, time) {
  const a = [];
  if (p.state !== "Ready") a.push(p.state);
  if (!Number.isFinite(p.at) || time - p.at > 120 || p.at > time)
    a.push("STALE");
  if (!p.families.includes(t.family)) a.push("WRONG_FAMILY");
  if (t.load === "Heavy" && !p.heavy) a.push("LOAD_LIMIT");
  if (p.fault) a.push("FAULT");
  if (p.clear !== true) a.push("NO_CLEARANCE");
  try {
    if (energy(p) < n) a.push("SHORT_WH " + (n - energy(p)));
  } catch {
    a.push("UNKNOWN");
  }
  return a;
}
export const rng = (seed) => () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
export const fit = (a, b) => a.wh - b.wh || a.id.localeCompare(b.id);
export function pack(id, slot, wh, families = ["Flex"], extra = {}) {
  const p = {
    id,
    slot,
    station: slot[0],
    rated: 6000,
    soc: Math.ceil(wh / 60),
    health: 98,
    delivery: 98,
    cycles: 110 + id.charCodeAt(0),
    override: wh,
    families,
    state: "Ready",
    at: 36000,
    clear: true,
    heavy: true,
    ...extra,
  };
  return { ...p, wh: energy(p) };
}
export function fixture(name = "D17") {
  let packs = [
    pack("B1", "A01", 5600),
    pack("B2", "A02", 4332, ["Flex"], {
      rated: 5000,
      soc: 96,
      health: 95,
      delivery: 95,
      override: undefined,
    }),
    pack("B3", "A03", 4100),
    pack("B4", "A04", 5000, ["Flex"], { fault: true }),
    pack("B5", "A05", 4800, ["Flex"], { state: "Held", until: 36600 }),
  ];
  if (name === "V2")
    packs = [
      pack("S", "A01", 4400, ["Flex", "Specialist"]),
      pack("L", "A02", 5000),
    ];
  if (name === "C150")
    packs = [
      pack("P1", "A01", 4250),
      pack("P2", "B01", 3750),
      pack("P3", "C01", 2750),
    ];
  else
    packs.push(
      ...[1, 2, 3, 4].map((i) =>
        pack(
          "N" + i,
          "B0" + i,
          4500 + i * 150,
          i === 4 ? ["Flex", "Specialist"] : ["Flex"],
        ),
      ),
      pack("E1", "C01", 3000),
    );
  if (name === "W1")
    packs = [
      pack("W", "A01", 3800, ["Flex"], {
        state: "Charging",
        until: 36420,
        target: 4500,
      }),
      ...packs.filter((p) => p.station !== "A"),
    ];
  const rand = rng(17),
    history = [];
  for (let day = 1; day <= 14; day++)
    for (const station of ["A", "B", "C"])
      for (let hour = 8; hour < 20; hour++)
        for (
          let j = 0;
          j < (station === "B" ? 1 : station === "C" ? 2 : 3);
          j++
        ) {
          const family = rand() < 0.22 ? "Specialist" : "Flex",
            load = rand() < 0.5 ? "Heavy" : "Medium";
          history.push({
            day,
            station,
            hour,
            family,
            load,
            rate: (load === "Heavy" ? 52 : 50) + (day % 3) - 1,
            wh: Math.round(3000 + rand() * 2500),
            completed: day !== 14,
          });
        }
  return {
    name,
    time: 36000,
    version: 1,
    station: "A",
    driver: "D17",
    trip: {
      m: name === "C150" ? 150000 : 70000,
      family: "Flex",
      load: "Medium",
    },
    packs,
    installed: pack("R3", "A00", name === "W1" ? 500 : 100),
    history,
    mix: 75,
    seed: 17,
    events: [],
    receipts: [],
    closed: [],
    roads:
      name === "C150"
        ? [
            ["A", "B", 65000, 7800],
            ["B", "C", 50000, 6000],
          ]
        : [
            ["A", "B", 3000, 360],
            ["B", "C", 12000, 1440],
          ],
    queue: { A: 0, B: name === "W1" ? 8 : 0, C: 0 },
    service: 300,
    open: 28800,
    close: 72000,
  };
}
export function forecast(s, station) {
  return s.history.filter(
    (x) => x.station === station && x.hour === Math.floor(s.time / 3600) % 24,
  );
}
export function rate(s) {
  const a = s.history
    .filter(
      (x) =>
        x.completed && x.family === s.trip.family && x.load === s.trip.load,
    )
    .slice(-150)
    .map((x) => x.rate)
    .sort((a, b) => a - b);
  return a.length < 5
    ? { rate: 50, source: "Vehicle fallback" }
    : {
        rate: a[Math.floor(a.length / 2)],
        source: "Median of " + a.length + " completed trips",
      };
}
export function scenarios(s, rows) {
  if (s.name === "V2")
    return [0, 1, 2, 3].map((i) => ({
      weight: i === 3 ? (100 - s.mix) / 100 : s.mix / 300,
      events: [
        {
          min: 5,
          family: i === 3 ? "Flex" : "Specialist",
          wh: i === 3 ? 4800 : 4000,
        },
      ],
    }));
  const rand = rng(s.seed + Math.floor(s.time / 3600)),
    local = s.packs.filter((p) => p.station === s.station);
  return Array.from({ length: 64 }, () => {
    /** @type {Array<{min:number,family?:string,wh?:number,fault?:string}>} */
    const events = [{ min: 5, family: "Flex", wh: 5250 }];
    for (let i = 1; i < rows.length / 14; i++) {
      const r = rows[Math.floor(rand() * rows.length)];
      events.push({
        min: 10 + Math.floor(rand() * 49),
        family: r.family,
        wh: r.wh,
      });
    }
    if (rand() < 0.15 && local.length)
      events.push({
        min: 8,
        fault: local[Math.floor(rand() * local.length)].id,
      });
    return { weight: 1 / 64, events: events.sort((a, b) => a.min - b.min) };
  });
}
export function branch(
  stock,
  first,
  events,
  horizon = 60,
  ports = 1,
  record = false,
) {
  const pool = stock.filter((p) => p.id !== first).map((p) => ({ ...p })),
    queue = [],
    log = [];
  let served = 0,
    wait = 0,
    free = Array(ports).fill(0);
  if (ports)
    free[0] = Math.max(
      0,
      ...pool
        .filter((p) => p.state === "Charging" && Number.isFinite(p.ready))
        .map((p) => p.ready),
    );
  for (let min = 0; min <= horizon; min++) {
    const now = events.filter((e) => e.min === min);
    for (const e of now)
      if (e.fault) {
        const p = pool.find((x) => x.id === e.fault);
        if (p) p.fault = true;
      }
    for (const p of pool)
      if (p.ready <= min) {
        p.ready = Infinity;
        p.state = "Ready";
        p.wh = p.target ?? p.wh;
      }
    for (const e of now) if (e.family) queue.push(e);
    const issued = [];
    for (const q of [...queue]) {
      const p = pool
        .filter(
          (p) =>
            !p.fault &&
            p.state === "Ready" &&
            p.families.includes(q.family) &&
            p.wh >= q.wh,
        )
        .sort(fit)[0];
      if (!p) continue;
      served++;
      wait += min - q.min;
      queue.splice(queue.indexOf(q), 1);
      issued.push(p.id);
      p.state = "Away";
      if (ports) {
        const port = free.indexOf(Math.min(...free));
        free[port] =
          Math.max(free[port], min + Math.ceil(q.wh / 120) + 2) +
          Math.ceil(q.wh / 100);
        p.ready = free[port];
        p.target = p.rated;
      }
    }
    if (record && (now.length || issued.length || !min))
      log.push({
        min,
        now,
        issued,
        served,
        wait: wait + queue.reduce((a, q) => a + min - q.min, 0),
        pending: queue.length,
        stock: pool
          .filter((p) => !p.fault && p.state === "Ready")
          .map((p) => p.id),
      });
  }
  return {
    served,
    wait: wait + queue.reduce((a, q) => a + horizon - q.min, 0),
    log,
  };
}
export function verse(
  stock,
  choices,
  streams,
  budget = Infinity,
  deadline = Infinity,
) {
  const scores = [];
  for (const p of choices) {
    let served = 0,
      wait = 0,
      distribution = {};
    for (const x of streams) {
      if (--budget < 0 || performance.now() >= deadline) return null;
      const r = branch(stock, p.id, x.events);
      served += r.served * x.weight;
      wait += r.wait * x.weight;
      distribution[r.served] = (distribution[r.served] || 0) + x.weight;
    }
    scores.push({ ...p, served, wait, distribution });
  }
  return performance.now() >= deadline
    ? null
    : scores.sort(
        (a, b) => b.served - a.served || a.wait - b.wait || fit(a, b),
      );
}
export function chain(s, r) {
  const options = [],
    open = (a, t) =>
      !s.closed.includes(a) && t % 86400 >= s.open && t % 86400 < s.close;
  function visit(a, m, time, legs) {
    if (!open(a, time)) return;
    const depart = time + (legs.length ? s.queue[a] * 60 + s.service : 0);
    if (!open(a, depart)) return;
    const stock = s.packs.filter((p) => p.station === a).sort(fit);
    for (const [, to, d, sec] of [
      [a, "End", m, (m * 0.12) | 0],
      ...s.roads.filter(
        (e) =>
          e[0] === a &&
          e[2] < m &&
          legs.length < 2 &&
          !legs.some((l) => l.from === e[1]),
      ),
    ]) {
      const wh = need(d, r),
        arrive = depart + sec;
      const choices = stock.filter((p) => !gates(p, s.trip, wh, s.time).length);
      if (
        !legs.length &&
        to !== "End" &&
        s.installed &&
        !gates(s.installed, s.trip, wh, s.time).length
      )
        choices.unshift(s.installed);
      const p = choices[0];
      if (!p) continue;
      const next = [
        ...legs,
        {
          from: a,
          to,
          m: d,
          depart,
          arrive,
          wh,
          extra: p.wh - wh,
          id: p.id,
          installed: p === s.installed,
          start: time,
          end: time + 600,
        },
      ];
      if (to === "End")
        options.push({
          legs: next,
          minutes: Math.round(
            (arrive -
              s.time -
              s.trip.m * 0.12 -
              (next[0].installed ? s.service : 0)) /
              60,
          ),
          kind: "Route",
        });
      else visit(to, s.name === "W1" ? m : m - d, arrive, next);
    }
  }
  visit(s.station, s.trip.m, s.time, []);
  for (const p of s.packs)
    if (
      open(s.station, s.time) &&
      p.station === s.station &&
      p.state === "Charging" &&
      p.until > s.time &&
      open(s.station, p.until) &&
      !gates(
        { ...p, state: "Ready", override: p.target },
        s.trip,
        need(s.trip.m, r),
        s.time,
      ).length
    )
      options.push({
        kind: "Wait",
        minutes: Math.ceil((p.until - s.time) / 60),
        legs: [],
        id: p.id,
      });
  return options.sort(
    (a, b) => a.minutes - b.minutes || a.legs.length - b.legs.length,
  );
}
export function decide(s, budget = Infinity) {
  const info = rate(s),
    n = need(s.trip.m, info.rate),
    local = s.packs
      .filter((p) => p.station === s.station)
      .map((p) => ({
        ...p,
        reasons: [
          ...gates(p, s.trip, n, s.time),
          ...(s.closed.includes(s.station) ||
          s.time % 86400 < s.open ||
          s.time % 86400 >= s.close
            ? ["CLOSED"]
            : []),
        ],
      }));
  const choices = local.filter((p) => !p.reasons.length).sort(fit),
    rows = forecast(s, s.station);
  let ranked = choices,
    reason = choices.length ? "Only eligible pack" : "SwapChain",
    samples = 0;
  if (choices.length > 1) {
    const deadline = performance.now() + 250,
      streams = rows.length && !s.noForecast ? scenarios(s, rows) : [];
    const scores = streams.length
      ? verse(
          local
            .filter(
              (p) =>
                !p.reasons.some(
                  (x) =>
                    !["Charging", "Held"].includes(x) &&
                    !x.startsWith("SHORT") &&
                    x !== "WRONG_FAMILY",
                ),
            )
            .map((p) => ({
              ...p,
              ready: p.until ? Math.ceil((p.until - s.time) / 60) : Infinity,
            })),
          choices,
          streams,
          budget,
          deadline,
        )
      : null;
    if (scores) {
      ranked = scores;
      samples = streams.length;
      reason = "SwapVerse";
    } else reason = streams.length ? "SIM_TIMEOUT" : "No forecast";
  }
  return {
    ...info,
    n,
    local,
    ranked,
    reason,
    samples,
    options: choices.length ? [] : chain(s, info.rate),
  };
}
