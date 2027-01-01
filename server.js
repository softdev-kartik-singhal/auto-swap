import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { fixture } from "./engine.js";
import { describe, transition, check, tick } from "./simulation.js";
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
let cache;
function view(s) {
  if (cache?.version === s.version) return cache;
  cache = describe(s, demo);
  db.prepare("INSERT OR IGNORE INTO snapshots VALUES(?,?)").run(
    s.version,
    json(cache),
  );
  return cache;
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
            const current = load(),
              s = transition(current, b, demo, view(current).decision),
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
