import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { fixture, decide, gates, forecast, pack } from "./engine.js";
const db = new DatabaseSync(process.env.DB || "demo.sqlite");
const demo = process.env.DEMO !== "0";
db.exec(
  "PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS demo(id INTEGER PRIMARY KEY,data TEXT); CREATE TABLE IF NOT EXISTS actions(key TEXT PRIMARY KEY,body TEXT,result TEXT); CREATE TABLE IF NOT EXISTS snapshots(version INTEGER PRIMARY KEY,data TEXT); PRAGMA user_version=1",
);
const json = JSON.stringify;
db.prepare("INSERT OR IGNORE INTO demo VALUES(1,?)").run(json(fixture()));
function load() {
  return JSON.parse(db.prepare("SELECT data FROM demo").get().data);
}
function save(s) {
  db.prepare("UPDATE demo SET data=?").run(json(s));
}
function check(ok, message = "Check input", status = 422) {
  if (!ok) throw Object.assign(Error(message), { status });
}
const find = (s, id) => s.packs.find((p) => p.id === id);
function log(s, message) {
  s.events.unshift({ time: s.time, message, version: s.version });
}
function release(s, why) {
  for (const p of s.packs)
    if (p.owner === s.driver) {
      p.state = "Ready";
      delete p.owner;
      delete p.until;
    }
  if (s.hold || s.plan) log(s, why);
  delete s.hold;
  delete s.plan;
}
function tick(s, sec) {
  const end = s.time + sec;
  s.time = end;
  for (const p of s.packs) {
    if (!p.freeze) p.at = end;
    if (p.state === "Held" && !p.owner && p.until <= end) {
      p.state = "Ready";
      delete p.until;
    }
    if (p.state === "Transit" && p.until <= end) {
      p.station = p.dest;
      p.slot = p.dest + "T" + p.id;
      p.state = "Ready";
      delete p.until;
      log(s, p.id + " arrived at " + p.station);
    }
    if (p.state === "Inspection" && p.until <= end && !p.fault && p.clear) {
      const start = Math.max(
        p.until,
        ...s.packs
          .filter((x) => x.station === p.station && x.state === "Charging")
          .map((x) => x.until),
      );
      p.start = start;
      p.until = start + Math.ceil((p.rated - p.wh) * 0.6);
      p.target = p.rated;
      p.state = "Charging";
    }
    if (p.state === "Charging" && p.until <= end && !p.fault) {
      p.wh = p.override = p.target;
      p.soc = 100;
      p.state = "Ready";
      p.cycles++;
      delete p.until;
      log(s, p.id + " charge complete");
    }
  }

  if (s.installed && !s.installed.freeze) s.installed.at = end;
  if (s.travel && end >= s.travel.arrive) {
    const l = s.travel;
    s.installed.wh = s.installed.override = Math.max(
      0,
      s.installed.wh - Math.ceil((l.m * s.travel.rate) / 1000),
    );
    s.installed.soc = Math.ceil((s.installed.wh * 100) / s.installed.rated);
    s.station = l.to === "End" ? s.station : l.to;
    s.trip.m = s.name === "W1" && l.to !== "End" ? s.trip.m : s.trip.m - l.m;
    delete s.travel;
    if (l.to === "End") s.done = true;
    log(s, "Reached " + l.to);
  }
  if (s.hold?.until <= end || s.plan?.some((l) => l.end <= end)) {
    s.expired = s.hold?.id;
    release(s, "Reservation expired");
  }
  if (s.packs.some((p) => p.owner && p.freeze && end - p.at > 120))
    release(s, "Sensor stale");
  if (s.wait && decide(s).ranked.length) {
    s.wait = false;
    log(s, "Pack available for " + s.driver);
  }
}
function network(s) {
  return ["A", "B", "C"].map((a) => {
    const rows = forecast(s, a),
      packs = s.packs.filter((p) => p.station === a);
    const counts = ["Flex", "Specialist"].map((family) => ({
      family,
      stock: packs.filter(
        (p) => !gates(p, { family, load: "Medium" }, 1, s.time).length,
      ).length,
      demand: rows.filter((r) => r.family === family).length / 14,
    }));
    return {
      a,
      counts,
      packs,
      short: counts.some((c) => c.stock < c.demand),
      queue: s.queue[a] + Number(!!s.wait && s.station === a),
    };
  });
}
function suggestion(s, net) {
  for (const target of net)
    for (const c of target.counts)
      if (c.stock < c.demand && !s.closed.includes(target.a)) {
        for (const donor of net)
          if (donor.a !== target.a && !s.closed.includes(donor.a)) {
            const minutes = donor.a === "B" ? 15 : 30;
            if (
              (s.time % 3600) + minutes * 60 > 3600 ||
              (s.time % 86400) + minutes * 60 >= s.close
            )
              continue;
            const p = donor.packs.find(
              (p) =>
                !gates(p, { family: c.family, load: "Medium" }, 1, s.time)
                  .length &&
                donor.counts.every(
                  (k) =>
                    !p.families.includes(k.family) ||
                    k.stock > Math.ceil(k.demand) + 1,
                ),
            );
            if (p) return { id: p.id, from: donor.a, to: target.a, minutes };
          }
      }
}
let cache;
function view(s) {
  if (cache?.version === s.version) return cache;
  const start = performance.now(),
    decision = s.done || s.travel ? null : decide(s, s.timeout ? 0 : Infinity),
    net = network(s);
  const state = { ...s };
  delete state.history;
  cache = {
    ...state,
    decision,
    net,
    transfer: suggestion(s, net),
    algorithm: "1.0",
    latency: performance.now() - start,
    demo,
  };
  if (
    decision?.reason === "SIM_TIMEOUT" &&
    s.events[0]?.message !== "SIM_TIMEOUT • best fit"
  )
    log(s, "SIM_TIMEOUT • best fit");
  db.prepare("INSERT OR IGNORE INTO snapshots VALUES(?,?)").run(
    s.version,
    json(cache),
  );
  return cache;
}
function action(s, b) {
  const { op, role, id } = b;
  check(["Operator", "Driver", "Operations", "Replay"].includes(role));
  if (op === "swap" && b.hold && b.hold === s.expired)
    check(false, "Hold expired", 410);
  check(
    (b.version === s.version ||
      (s.running &&
        Number.isInteger(b.version) &&
        b.version >= s.lastAction &&
        b.version < s.version &&
        ["clock", "cancel"].includes(op))) &&
      b.station === s.station &&
      b.driver === s.driver,
    "State changed. Review the refreshed station.",
    409,
  );
  if (["hold", "swap", "next", "lookup", "checkin"].includes(op))
    check(role === "Operator");
  if (op === "transfer") check(role === "Operations");
  if (["trip", "book", "wait", "cancel"].includes(op))
    check(["Driver", "Operator"].includes(role));
  if (
    [
      "reset",
      "clock",
      "close",
      "fault",
      "freeze",
      "timeout",
      "mix",
      "offlinePack",
      "station",
      "forecast",
    ].includes(op)
  )
    check(demo, "Demo disabled", 403);
  const p = find(s, id),
    d = view(s).decision;
  s.version++;
  s.lastAction = s.version;
  switch (op) {
    case "reset":
      check(["D17", "V2", "C150", "W1"].includes(id));
      return { ...fixture(id), version: s.version };
    case "lookup":
      check(id === s.driver, "Unknown driver");
      break;
    case "next":
      check(s.done && !s.travel);
      s.done = false;
      s.driver = "D" + (17 + s.receipts.length);
      s.installed = pack("R" + (3 + s.receipts.length), "A00", 200, ["Flex"], {
        at: s.time,
      });
      s.trip = { family: "Flex", m: 50000, load: "Medium" };
      break;
    case "station":
      check(
        ["A", "B", "C"].includes(id) &&
          !s.hold &&
          !s.plan &&
          !s.travel &&
          !s.done,
      );
      s.station = id;
      s.wait = false;
      break;
    case "trip":
      check(
        d &&
          !s.travel &&
          !s.hold &&
          !s.plan &&
          Number.isInteger(b.m) &&
          b.m > 0 &&
          b.m <= 1000000 &&
          ["Medium", "Heavy"].includes(b.load) &&
          ["Flex", "Specialist"].includes(b.family),
        "Review distance, load or family",
      );
      s.trip = { m: b.m, load: b.load, family: b.family };
      s.wait = false;
      break;
    case "clock":
      if (typeof b.running === "boolean") {
        s.running = b.running;
        s.wall = Date.now();
      } else {
        check(Number.isInteger(b.sec) && b.sec > 0 && b.sec <= 86400);
        tick(s, b.sec);
      }
      break;
    case "close":
      check(["A", "B", "C"].includes(id));
      if (s.closed.includes(id)) s.closed = s.closed.filter((x) => x !== id);
      else {
        s.closed.push(id);
        if (s.station === id || s.plan?.some((l) => l.from === id))
          release(s, "Station closed");
      }
      break;
    case "freeze":
    case "fault":
      check(p);
      p[op] = !p[op];
      if (op === "freeze" && !p.freeze) p.at = s.time;
      if (p.fault && p.owner) release(s, "Fault on " + id);
      break;
    case "timeout":
      s.timeout = !s.timeout;
      break;
    case "forecast":
      s.noForecast = !s.noForecast;
      break;
    case "mix":
      check(Number.isInteger(b.mix) && b.mix >= 0 && b.mix <= 100);
      s.mix = b.mix;
      break;
    case "offlinePack":
      check(s.name === "W1" && !s.plan && !s.hold && !s.travel && !s.done);
      s.installed = null;
      delete find(s, "W").until;
      break;
    case "transfer": {
      const t = suggestion(s, network(s));
      check(t && t.id === id, "Stock changed", 409);
      Object.assign(p, {
        state: "Transit",
        dest: t.to,
        station: "Road",
        until: s.time + t.minutes * 60,
      });
      break;
    }
    case "wait":
      check(d && !s.hold && !s.plan);
      s.wait = !s.wait;
      break;
    case "cancel":
      release(s, "Cancelled");
      s.wait = false;
      break;
    case "book":
    case "hold":
    case "checkin": {
      check(d && !s.hold && !s.travel, "Already reserved", 409);
      let first;
      if (op === "checkin") {
        first = s.plan?.[0];
        check(
          first &&
            first.from === s.station &&
            s.time >= first.start &&
            s.time < first.end,
          "Outside arrival window",
          409,
        );
        s.plan.shift();
      } else {
        check(!s.plan, "Plan already active", 409);
        if (op === "book") {
          const option = d.options[b.index];
          check(
            option?.kind === "Route" && Array.isArray(option.legs),
            "Route changed",
            409,
          );
          const [head, ...rest] = option.legs;
          first = head;
          s.plan = rest;
          for (const l of rest) {
            const x = find(s, l.id);
            check(x.state === "Ready", "Pack taken", 409);
            Object.assign(x, {
              state: "Reserved",
              owner: s.driver,
              until: l.end,
            });
          }
        } else {
          check(d.ranked[0]?.id === id && p, "Choice changed", 409);
          first = { id, wh: d.n };
        }
      }
      s.wait = false;
      if (first.installed) {
        s.travel = { ...first, rate: d.rate };
        break;
      }
      const x = find(s, first.id);
      check(
        x &&
          x.station === s.station &&
          !s.closed.includes(s.station) &&
          (op !== "checkin" ||
            (x.owner === s.driver && x.state === "Reserved")) &&
          !gates({ ...x, state: "Ready" }, s.trip, first.wh, s.time).length,
        "Pack blocked",
        409,
      );
      s.hold = {
        id: "H" + s.version,
        pack: x.id,
        until: s.time + 120,
        leg: first,
        driver: s.driver,
      };
      Object.assign(x, { state: "Held", owner: s.driver, until: s.hold.until });
      break;
    }
    case "swap": {
      const h = s.hold;
      check(
        h && h.id === b.hold && h.driver === s.driver,
        "Hold no longer active",
        409,
      );
      check(b.scanned === h.pack, "Wrong outgoing barcode");
      check(
        b.returned === (s.installed?.id ?? "NONE"),
        "Returned pack does not belong to this driver",
      );
      const x = find(s, h.pack);
      check(
        x.owner === s.driver &&
          x.station === s.station &&
          x.state === "Held" &&
          !s.closed.includes(s.station) &&
          s.time % 86400 >= s.open &&
          s.time % 86400 < s.close &&
          !gates({ ...x, state: "Ready" }, s.trip, h.leg.wh, s.time).length,
        "Recheck failed",
        409,
      );
      s.receipts.unshift({
        id: "S" + s.version,
        driver: s.driver,
        time: s.time,
        station: s.station,
        out: x.id,
        in: b.returned,
        hold: h.id,
      });
      s.packs = s.packs.filter((y) => y !== x);
      if (s.installed)
        s.packs.push({
          ...s.installed,
          slot: x.slot,
          station: s.station,
          state: "Inspection",
          until: s.time + 120,
          at: s.time,
        });
      delete x.owner;
      delete x.until;
      s.installed = { ...x, state: "Ready", station: "Vehicle", slot: "" };
      delete s.hold;
      if (h.leg.to) {
        const depart = Math.max(s.time, h.leg.depart);
        s.travel = {
          ...h.leg,
          rate: d.rate,
          depart,
          arrive: depart + h.leg.arrive - h.leg.depart,
        };
        if (!s.plan?.length) delete s.plan;
      } else s.done = true;
      break;
    }
    default:
      check(false);
  }
  log(
    s,
    op +
      " " +
      (id || b.scanned || s.driver) +
      (op === "swap"
        ? " ← " + b.returned
        : op === "book"
          ? " " + [s.hold?.pack, ...s.plan.map((l) => l.id)].join(" ")
          : ""),
  );
  return s;
}
function transaction(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const r = fn();
    db.exec("COMMIT");
    return r;
  } catch (e) {
    cache = null;
    db.exec("ROLLBACK");
    throw e;
  }
}
function sync() {
  const s = load();
  if (s.running) {
    const sec = Math.floor((Date.now() - s.wall) / 1000);
    if (sec > 0) {
      tick(s, sec);
      s.wall += sec * 1000;
      s.version++;
      save(s);
    }
  }
  return s;
}
if (process.argv.includes("--reset")) {
  check(demo);
  save({ ...fixture(), version: load().version + 1 });
} else if (!process.argv.includes("--setup")) {
  createServer(async (req, res) => {
    const send = (data, status = 200) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(json(data));
    };
    try {
      if (req.url === "/health") return send({ ok: true });
      if (req.url === "/v1/replay") {
        const rows = db
          .prepare(
            "SELECT data FROM snapshots WHERE json_array_length(data,'$.decision.ranked')>=2 AND json_extract(data,'$.hold') IS NULL ORDER BY version DESC LIMIT 20",
          )
          .all();
        return send(
          rows.map((row) => {
            const { decision, version, name, mix, time, station } = JSON.parse(
              row.data,
            );
            return { decision, version, name, mix, time, station };
          }),
        );
      }
      if (req.url === "/v1/state") return send(transaction(() => view(sync())));
      if (req.url === "/v1/action") {
        check(
          req.method === "POST" &&
            req.headers["content-type"] === "application/json",
        );
        if (req.headers.origin)
          check(
            req.headers.origin === "http://" + req.headers.host,
            "Origin rejected",
            403,
          );
        let raw = "";
        for await (const piece of req) {
          raw += piece;
          check(raw.length < 4096);
        }
        const key = req.headers["idempotency-key"];
        check(typeof key === "string" && key.length > 0 && key.length <= 100);
        let b;
        try {
          b = JSON.parse(raw);
        } catch {
          check(false);
        }
        check(b && typeof b.op === "string");
        transaction(sync);
        return send(
          transaction(() => {
            const old = db
              .prepare("SELECT * FROM actions WHERE key=?")
              .get(key);
            if (old) {
              check(old.body === raw, "Key reused", 409);
              return JSON.parse(old.result);
            }
            const s = action(load(), b),
              result = view(s);
            save(s);
            db.prepare("INSERT INTO actions VALUES(?,?,?)").run(
              key,
              raw,
              json(result),
            );
            return result;
          }),
        );
      }
      const file = ["/app.js", "/app.css", "/qr.svg"].includes(req.url)
        ? req.url
        : "/index.html";
      const data = readFileSync("dist" + file);
      res.setHeader(
        "Content-Type",
        file.endsWith("js")
          ? "text/javascript"
          : file.endsWith("css")
            ? "text/css"
            : file.endsWith("svg")
              ? "image/svg+xml"
              : "text/html; charset=utf-8",
      );
      res.end(data);
    } catch (e) {
      if (!e.status) console.error(e);
      send({ error: e.status ? e.message : "Server error" }, e.status || 500);
    }
  }).listen(Number(process.env.PORT || 4173), "127.0.0.1", () =>
    console.log("SwapSense running"),
  );
}
