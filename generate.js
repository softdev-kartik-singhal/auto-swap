import { rng } from "./engine.js";
import { writeFileSync } from "node:fs";
const stress = process.argv.includes("--stress"),
  seed = Number(process.env.SEED || 17),
  rand = rng(seed);
const list = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
const stations = list(stress ? 25 : 3, (id) => ({
  id,
  ports: Array(2 + (id % 4)).fill(0),
  open: 8,
  close: 20,
}));
const drivers = list(stress ? 2000 : 50, (id) => ({
  id,
  family: rand() < 0.2 ? "Specialist" : "Flex",
  factor: 0.9 + rand() * 0.2,
}));
const packs = list(stress ? 1000 : 30, (id) => ({
  id,
  station: id % stations.length,
  rated: 6000,
  dual: rand() < 0.4,
  ready: 0,
}));
const requests = list(stress ? 100000 : 500, (id) => {
  const day = Math.floor(rand() * 28),
    hour = rand() < 0.5 ? (rand() < 0.5 ? 9 : 18) : 8 + Math.floor(rand() * 12);
  const station = Math.floor(rand() * stations.length),
    driver = drivers[Math.floor(rand() * drivers.length)];
  const rate = [40, 50, 60][Math.floor(rand() * 3)],
    km = Math.ceil(90 * rand());
  return {
    id,
    time: day * 1440 + hour * 60 + Math.floor(rand() * 60),
    station,
    driver: driver.id,
    rate,
    km,
    actual: Math.ceil(km * rate * driver.factor * (0.9 + rand() * 0.2)),
  };
}).sort((a, b) => a.time - b.time);
const byStation = stations.map((a) => packs.filter((p) => p.station === a.id));
for (const q of requests) {
  const p = byStation[q.station].find(
    (p) =>
      p.ready <= q.time &&
      (p.dual || drivers[q.driver].family === "Flex") &&
      p.rated >= Math.ceil(q.km * q.rate * 1.2),
  );
  if (!p) {
    q.outcome = "unserved";
    continue;
  }
  if (rand() < 0.01) {
    p.ready = q.time + 180;
    q.outcome = "fault";
    continue;
  }
  q.pack = p.id;
  q.outcome = q.actual > p.rated ? "interrupted" : "completed";
  q.returnWh = Math.max(0, p.rated - q.actual);
  const a = stations[q.station].ports,
    index = a.indexOf(Math.min(...a));
  p.ready = a[index] =
    Math.max(q.time + q.km * 2 + 2, a[index]) +
    Math.ceil((p.rated - q.returnWh) / 100);
}
writeFileSync(
  "synthetic.json",
  JSON.stringify({ seed, stations, drivers, packs, requests }),
);
console.log(
  "Generated synthetic.json",
  stations.length,
  drivers.length,
  packs.length,
  requests.length,
);
