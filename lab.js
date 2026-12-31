import { rng, fit, pack, verse, chain, need, branch } from "./engine.js";
export const defaults = {
  seed: 17,
  mix: 75,
  horizon: 60,
  arrivals: 12,
  fleet: 8,
  faults: 10,
  ports: 2,
  compatible: 40,
  demand: 70,
};
export function replay(c, stock, first, longTrip = false) {
  const rand = rng(c.seed),
    events = [];
  for (let i = 0; i < c.arrivals; i++) {
    const min = 5 + Math.floor(((c.horizon - 5) * i) / c.arrivals);
    const specialist = rand() * 100 < c.mix;
    if (longTrip && !i) {
      events.push({ min, family: "Flex", wh: 5250 });
      continue;
    }
    if (i && rand() * 100 < c.faults)
      events.push({ min, fault: stock[Math.floor(rand() * stock.length)].id });
    events.push({
      min,
      family: specialist ? "Specialist" : "Flex",
      wh: specialist ? 4000 : 4800,
    });
  }
  return branch(stock, first, events, c.horizon, c.ports, true).log;
}
export function evaluate(c, policy) {
  const rand = rng(c.seed),
    tie = rng(c.seed + 932),
    plan = rng(c.seed + 13579);
  const packs = Array.from({ length: c.fleet }, (_, i) => {
    const a = i % 4 === 3 ? "B" : "A",
      rated = 4400 + Math.floor(rand() * 1600);
    return {
      ...pack(
        "P" + i,
        a + i,
        Math.round(rated * (0.65 + 0.35 * rand())),
        rand() * 100 < c.compatible ? ["Flex", "Specialist"] : ["Flex"],
      ),
      rated,
      fault: false,
      back: Infinity,
      used: 0,
      soc: 0,
    };
  });
  packs.forEach((p) => (p.soc = Math.floor((100 * p.wh) / p.rated)));
  const requests = Array.from({ length: c.arrivals }, (_, i) => {
    const min = Math.floor((i * c.horizon) / c.arrivals);
    const m = 1000 * Math.round(c.demand * (0.35 + rand())),
      family = rand() * 100 < c.mix ? "Specialist" : "Flex";
    return {
      id: i,
      min,
      m,
      family,
      actual: Math.ceil((m * 50 * (0.89 + 0.34 * rand())) / 1000),
      fault: rand() * 100 < c.faults ? Math.floor(rand() * c.fleet) : -1,
    };
  });
  const ports = Array(c.ports).fill(0),
    journeys = [];
  for (const q of requests) {
    if (q.fault >= 0) packs[q.fault].fault = true;
    for (const p of packs)
      if (p.back <= q.min) {
        p.state = "Ready";
        p.wh = p.override = p.rated;
        p.soc = 100;
        p.back = Infinity;
      }
    const stock = packs.filter(
        (p) => p.station === "A" && p.state === "Ready" && !p.fault,
      ),
      choices = stock
        .filter((p) => p.families.includes(q.family) && p.wh >= need(q.m, 50))
        .sort(fit);
    let chosen = choices[0],
      legs = [],
      detour = 0,
      wait = 0;
    if (chosen && policy === "A")
      chosen = choices[Math.floor(tie() * choices.length)];
    if (chosen && policy === "B")
      chosen = choices.sort(
        (a, b) => b.soc - a.soc || a.id.localeCompare(b.id),
      )[0];
    if (choices.length > 1 && ["D", "E"].includes(policy)) {
      const streams = Array.from({ length: 4 }, () => ({
        weight: 0.25,
        events: [
          {
            min: 5,
            family: plan() * 100 < c.mix ? "Specialist" : "Flex",
            wh: need(1000 * Math.round(c.demand * (0.35 + plan())), 50),
          },
        ],
      }));
      const winner = verse(stock, choices, streams)[0];
      chosen = choices.find((x) => x.id === winner.id);
    }
    if (chosen) legs = [chosen];
    else if (policy === "E") {
      const option = chain(
        {
          packs,
          time: 36000,
          open: 0,
          close: 86400,
          station: "A",
          trip: { family: q.family, m: q.m },
          roads: [["A", "B", 30000, 3900]],
          closed: [],
          service: 300,
          queue: { B: 2 },
        },
        50,
      )[0];
      if (option) {
        legs = option.legs.map((l) => packs.find((p) => p.id === l.id));
        detour = 5;
        wait = 2;
      }
    }
    let status = "unserved",
      finish =
        q.min + Math.ceil(q.m * 0.002) + detour + wait + 5 * (legs.length - 1);
    if (legs.length) {
      status = finish <= c.horizon + 120 ? "completed" : "inProgress";
      for (const [i, p] of legs.entries()) {
        const actual =
          legs.length === 1
            ? q.actual
            : i
              ? q.actual - Math.ceil((q.actual * 30000) / q.m)
              : Math.ceil((q.actual * 30000) / q.m);
        if (actual > p.wh) status = "interrupted";
        const used = Math.min(p.wh, actual);
        p.used += used;
        p.wh -= used;
        p.state = "Away";
        if (ports.length) {
          const port = ports.indexOf(Math.min(...ports));
          p.back = ports[port] =
            Math.max(ports[port], finish + 2) +
            Math.ceil((p.rated - p.wh) / 100);
        }
      }
    }
    journeys.push({
      ...q,
      status,
      finish: legs.length ? finish : null,
      ids: legs.map((p) => p.id),
      wait,
      detour,
      stops: Math.max(0, legs.length - 1),
    });
  }
  const usage = packs.map((p) => p.used / p.rated);
  const result = {
    policy,
    spread: +(Math.max(...usage) - Math.min(...usage)).toFixed(3),
  };
  for (const key of [
    "completed",
    "unserved",
    "interrupted",
    "inProgress",
    "stops",
    "wait",
    "detour",
  ])
    result[key] = journeys.reduce(
      (a, j) => a + (j[key] ?? Number(j.status === key)),
      0,
    );
  return { result, journeys };
}
export const run = (c) => ["A", "B", "C", "D", "E"].map((p) => evaluate(c, p));
export function batch(c) {
  const rows = Array.from({ length: 30 }, (_, i) =>
    run({ ...c, seed: c.seed + i }).map((x) => x.result),
  );
  const deltas = [3, 4].map((k) =>
    rows.map((r) => r[k].completed - r[k - 1].completed),
  );
  return { config: c, rows, deltas };
}
