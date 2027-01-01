import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Zap,
  LayoutDashboard,
  CarFront,
  Network,
  History,
  SlidersHorizontal,
  Clock3,
  MapPin,
  ScanLine,
  ArrowRight,
  CheckCircle2,
  TriangleAlert,
  LockKeyhole,
  ChevronRight,
  Activity,
  Box,
  UserRound,
  Wifi,
  X,
  Layers,
  PlugZap,
  ShieldCheck,
  Radio,
  Languages,
} from "lucide-react";
import Replay from "./Replay.jsx";
import PlatformTour from "./PlatformTour.jsx";
import Guide from "./Guide.jsx";
import "./style.css";
const roles = {
  Operator: LayoutDashboard,
  Driver: CarFront,
  Operations: Network,
  Replay: History,
};
const fixtures = {
  D17: "Preserve the long-range pack",
  V2: "Specialist compatibility reversal",
  C150: "150 km · two intermediate swaps",
  W1: "Wait seven minutes or detour",
};
const fmt = (n) => n.toLocaleString("en-US"),
  km = (n) => +n.toFixed(2),
  time = (t) => new Date(t * 1000).toISOString().slice(11, 16);
const explain = (x) =>
  x.startsWith("SHORT")
    ? fmt(Number(x.split(" ")[1])) + " Wh short"
    : {
        STALE: "Stale reading",
        FAULT: "Fault",
        NO_CLEARANCE: "No clearance",
        WRONG_FAMILY: "Wrong family",
        LOAD_LIMIT: "Load limit",
        UNKNOWN: "Unknown reading",
        CLOSED: "Station closed",
      }[x] || x;
function Scanner({ value, set, label, sample }) {
  const video = useRef(null),
    [active, toggle] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    if (!active) return;
    let controls,
      stop = false;
    import("@zxing/browser")
      .then(async ({ BrowserMultiFormatReader }) => {
        if (stop) return;
        controls = await new BrowserMultiFormatReader().decodeFromVideoDevice(
          undefined,
          video.current,
          (result) => {
            if (result && /^[A-Z0-9]{1,12}$/.test(result.getText())) {
              set(result.getText());
              toggle(false);
            }
          },
        );
        if (stop) controls.stop();
      })
      .catch((err) => {
        console.warn(err.message);
        fail("Camera unavailable. Enter the ID manually.");
        toggle(false);
      });
    return () => {
      stop = true;
      controls?.stop();
    };
  }, [active]);
  return (
    <div>
      <label>{label}</label>
      <div className="row">
        <input
          aria-label={label}
          placeholder={sample}
          value={value}
          onChange={(e) =>
            set(
              e.target.value
                .toUpperCase()
                .replace(/[^A-Z0-9]/g, "")
                .slice(0, 12),
            )
          }
        />
        <button aria-label={"Scan " + label} onClick={() => toggle(!active)}>
          <ScanLine />
        </button>
        <button onClick={() => set(sample)}>Sample</button>
      </div>
      {active && <video ref={video} muted />}
      {error && <small>{error}</small>}
    </div>
  );
}
function App() {
  const [tour, showTour] = useState(location.pathname === "/tour");
  const [dirty, mark] = useState(false),
    [s, set] = useState(null),
    [role, switchRole] = useState(
      Object.keys(roles).find(
        (r) => location.pathname === "/" + r.toLowerCase(),
      ) || "Operator",
    ),
    [error, fail] = useState(""),
    [offline, disconnect] = useState(false),
    [panel, open] = useState(""),
    [busy, lock] = useState(false),
    [hi, hindi] = useState(false);
  const dialog = useRef(null);
  const apply = (x) =>
    set((old) => (old && old.version >= x.version ? old : x));
  async function refresh() {
    try {
      const r = await fetch("/v1/state");
      if (!r.ok) throw Error();
      apply(await r.json());
      disconnect(false);
    } catch {
      disconnect(true);
    }
  }
  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 1500);
    const off = () => disconnect(true);
    window.addEventListener("offline", off);
    window.addEventListener("online", refresh);
    return () => clearInterval(interval);
  }, []);
  useEffect(() => {
    if (panel) dialog.current?.showModal();
    else dialog.current?.close();
  }, [panel]);
  async function act(op, data = {}) {
    if (busy || offline) return false;
    lock(true);
    fail("");
    try {
      const r = await fetch("/v1/action", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          op,
          role,
          version: s.version,
          station: s.station,
          driver: s.driver,
          ...data,
        }),
      });
      const next = await r.json();
      if (!r.ok) {
        fail(next.error);
        await refresh();
        return false;
      }
      apply(next);
      return true;
    } catch {
      disconnect(true);
      fail("Connection lost. Verify the station before retrying.");
      return false;
    } finally {
      lock(false);
    }
  }
  if (!s)
    return (
      <main>{offline ? "Offline · reconnecting…" : "Opening station…"}</main>
    );
  const d = s.decision,
    p = d?.ranked[0],
    driver = role === "Driver",
    a = s.net.find((x) => x.a === s.station),
    passport = s.packs.find((x) => x.id === panel),
    ctx = { mark, s, d, p, act, open, driver, hi: driver && hi };
  const alert = error && (
    <button className="warning" onClick={() => fail("")}>
      {error} <X />
    </button>
  );
  return (
    <>
      <header>
        <nav>
          <strong>
            <span className="logo">
              <Zap fill="currentColor" />
            </span>
            SwapSense
          </strong>
          <div className="roles" aria-label="Demo role selector">
            {Object.entries(roles).map(([r, I]) => (
              <button
                key={r}
                aria-pressed={role === r}
                onClick={() => {
                  switchRole(r);
                  history.replaceState(
                    null,
                    "",
                    "/" + (r === "Operator" ? "" : r.toLowerCase()),
                  );
                  fail("");
                }}
              >
                <I />
                {r}
              </button>
            ))}
          </div>
          <div className="row tools">
            <button className="tour-launch" onClick={() => showTour(true)}>
              <Zap />
              Platform tour
            </button>
            <Guide {...ctx} role={role} dirty={dirty} />
            <button className="demo" onClick={() => open("Demo")}>
              <SlidersHorizontal />
              Demo · {s.name}
            </button>
          </div>
        </nav>
      </header>
      <main>
        <div className="between heading">
          <div>
            <div className="kicker">
              <span className="dot" /> Simulated station &nbsp; / &nbsp; Gwalior
            </div>
            <h1>
              {
                {
                  Operator: "Swap desk",
                  Driver: "Your journey",
                  Operations: "Network overview",
                  Replay: "Decision replay",
                }[role]
              }
            </h1>
          </div>
          <div className="row meta">
            <span className={offline ? "warn" : "green"}>
              <Wifi /> {offline ? "Offline · read only" : "Connected"}
            </span>
            <span>
              <Clock3 /> {time(s.time)} IST
            </span>
            <span>
              <MapPin />
              <select
                aria-label="Station"
                disabled={
                  busy ||
                  offline ||
                  !!(s.hold || s.plan || s.travel || s.done) ||
                  !s.demo
                }
                value={s.station}
                onChange={(e) => act("station", { id: e.target.value })}
              >
                {s.net.map((n) => (
                  <option key={n.a} value={n.a}>
                    Station {n.a}
                  </option>
                ))}
              </select>
            </span>
          </div>
        </div>
        {alert}
        <fieldset disabled={offline || busy}>
          {s.demo && role === "Operator" && (
            <div className="shortcuts" role="group" aria-label="Demo scenarios">
              {Object.entries({
                D17: "Normal swap",
                V2: "Future demand",
                C150: "Long route",
                W1: "Local wait",
              }).map(([id, text]) => (
                <button
                  key={id}
                  aria-pressed={id === s.name}
                  title={fixtures[id]}
                  onClick={() => {
                    if (
                      confirm(
                        "Reset the shared demo to " +
                          id +
                          "? Active reservations will be cleared.",
                      )
                    )
                      act("reset", { id });
                  }}
                >
                  <b>{id}</b>
                  {text}
                </button>
              ))}
            </div>
          )}
          {role === "Operations" ? (
            <Operations {...ctx} />
          ) : role === "Replay" ? (
            <Replay {...ctx} />
          ) : (
            <>
              {driver && (
                <button onClick={() => hindi(!hi)}>
                  <Languages />
                  {hi ? "English" : "हिन्दी"}
                </button>
              )}
              {s.events[0]?.message.startsWith("clock") &&
                s.events
                  .slice(1, 4)
                  .some(
                    (e) =>
                      e.version === s.version &&
                      e.message.includes("charge complete"),
                  ) && (
                  <p className="green" role="status">
                    Charging complete · stock updated
                  </p>
                )}
              <div className="columns">
                <Trip
                  {...ctx}
                  key={s.driver + s.name + JSON.stringify(s.trip) + s.station}
                />
                <section className="result" aria-live="polite">
                  {dirty ? (
                    <h2>Confirm your edited trip to recalculate.</h2>
                  ) : (
                    <Result {...ctx} key={s.hold?.id || s.name} />
                  )}
                </section>
              </div>
              {!driver && (
                <section className="cabinet">
                  <div className="between">
                    <h2>
                      <Layers />
                      Battery cabinet
                    </h2>
                    <small>
                      <Radio /> Inventory · {time(s.time)} IST &nbsp; / &nbsp;
                      Queue {a.queue}
                    </small>
                  </div>
                  <div className="slots">
                    {a.packs.map((x) => {
                      const reasons = dirty
                          ? []
                          : d?.local.find((y) => y.id === x.id)?.reasons || [],
                        chosen =
                          (p?.id === x.id && !dirty && !s.hold && !s.plan) ||
                          s.hold?.pack === x.id,
                        Icon = x.fault
                          ? TriangleAlert
                          : x.state === "Charging"
                            ? PlugZap
                            : x.owner || x.state === "Held"
                              ? LockKeyhole
                              : reasons.length
                                ? TriangleAlert
                                : CheckCircle2;
                      return (
                        <button
                          key={x.id}
                          className={
                            "slot " +
                            (chosen ? "selected " : "") +
                            (x.fault
                              ? "red"
                              : x.state !== "Ready"
                                ? "gray"
                                : reasons.length
                                  ? "amber"
                                  : "")
                          }
                          onClick={() => open(x.id)}
                        >
                          <div className="between">
                            <b>{x.slot}</b>
                            <small>
                              {x.id}
                              <ChevronRight />
                            </small>
                          </div>
                          <div className="bar">
                            <i style={{ width: x.soc + "%" }} />
                          </div>
                          <div className="between">
                            <strong>{fmt(x.wh)} Wh</strong>
                            <small>{x.soc}%</small>
                          </div>
                          <span>
                            <Icon />
                            {x.fault
                              ? "Fault"
                              : chosen && !s.hold
                                ? "Recommended"
                                : reasons.length
                                  ? explain(reasons[0])
                                  : x.state}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {!a.packs.length && <p>No stock here.</p>}
                </section>
              )}
              {!dirty && d && !s.hold && !s.plan && <Evidence {...ctx} />}
            </>
          )}
        </fieldset>
        <footer>
          SwapSense &nbsp; / &nbsp; Demo role selector in navigation · Synthetic
          data only
        </footer>
      </main>
      {tour && (
        <PlatformTour
          auto={
            location.pathname === "/tour" &&
            new URLSearchParams(location.search).has("play")
          }
          exit={() => {
            showTour(false);
            if (location.pathname === "/tour")
              history.replaceState(null, "", "/");
          }}
        />
      )}
      <dialog ref={dialog} onCancel={() => open("")}>
        <div className="between">
          <h2>{passport ? "Battery passport · " + panel : panel}</h2>
          <button aria-label="Close" onClick={() => open("")}>
            <X />
          </button>
        </div>
        {alert}
        <fieldset disabled={offline || busy}>
          {panel === "Demo" ? (
            <Demo {...ctx} />
          ) : panel === "Driver lookup" ? (
            <Lookup {...ctx} />
          ) : (
            passport && <Passport {...ctx} x={passport} />
          )}
        </fieldset>
      </dialog>
    </>
  );
}
function Lookup({ s, act, open }) {
  const [value, set] = useState("");
  return (
    <>
      <Scanner {...{ value, set }} sample={s.driver} label="Driver ID" />
      <button
        className="primary"
        onClick={async () => {
          if (await act("lookup", { id: value })) open("");
        }}
      >
        Load driver
      </button>
      <button
        className="link"
        onClick={async () => {
          if (await act("lookup", { id: s.driver })) open("");
        }}
      >
        Sample scan · {s.driver}
      </button>
      <a href="/qr.svg" target="_blank">
        Print D17 QR ↗
      </a>
    </>
  );
}
function Trip({ mark, s, act, open, d, driver, hi }) {
  const [t, edit] = useState(s.trip);
  const changed = JSON.stringify(t) !== JSON.stringify(s.trip);
  useEffect(() => {
    mark(changed);
    return () => mark(false);
  }, [changed]);
  return (
    <section className="trip">
      <div className="between">
        <h2>
          <UserRound />
          {hi ? "यात्रा" : "Trip details"}
        </h2>
        {!driver && (
          <button className="link" onClick={() => open("Driver lookup")}>
            <ScanLine /> Scan ID
          </button>
        )}
      </div>
      <div className="person">
        <b>{s.driver}</b>
        <div>
          <strong>
            {s.driver === "D17" ? "Rajesh Kumar" : "Driver " + s.driver}
          </strong>
          <small>Electric three-wheeler</small>
        </div>
      </div>
      <fieldset disabled={!!(s.hold || s.plan || !d)}>
        <div className="row">
          <label>
            {hi ? "दूरी" : "Distance (km)"}
            <input
              type="number"
              min=".001"
              step=".001"
              value={t.m === null ? "" : t.m / 1000}
              onChange={(e) =>
                edit({
                  ...t,
                  m: e.target.value ? Math.round(+e.target.value * 1000) : null,
                })
              }
            />
          </label>
          <label>
            Vehicle family
            <select
              value={t.family}
              onChange={(e) => edit({ ...t, family: e.target.value })}
            >
              <option>Flex</option>
              <option>Specialist</option>
            </select>
          </label>
        </div>
        <label>Load class</label>
        <div className="seg">
          {["Medium", "Heavy"].map((load) => (
            <button
              key={load}
              aria-pressed={t.load === load}
              onClick={() => act("trip", { ...t, load })}
            >
              {load}
            </button>
          ))}
        </div>
        {(changed || driver) && (
          <button className="primary" onClick={() => act("trip", t)}>
            {hi ? "पुष्टि करें" : "Confirm trip"}
          </button>
        )}
      </fieldset>
      {d && !changed && (
        <div className="between bottom">
          <small>{d.rate} Wh/km · 20% reserve</small>
          <b>{fmt(d.n)} Wh</b>
        </div>
      )}
    </section>
  );
}
function Result({ s, p, d, act, driver, hi }) {
  const [out, scan] = useState(""),
    [ret, capture] = useState("");
  const h = s.hold,
    r = s.receipts[0],
    range = p && p.wh / d.rate;
  if (s.done || s.travel)
    return (
      <>
        <h2>
          <CheckCircle2 />
          {s.travel ? "Journey underway" : "Exchange complete"}
        </h2>
        {r && (
          <p>
            Receipt {r.id} · {r.driver} · Station {r.station} · {time(r.time)}{" "}
            IST
            <br />
            Issued {r.out} · Returned {r.in}
          </p>
        )}
        {s.travel &&
          s.plan?.map((l) => (
            <p key={l.id}>
              Reserved · {l.from} · {l.id} · {time(l.start)}–{time(l.end)}
            </p>
          ))}
        {s.travel && s.travel.to !== "End" && !s.plan && (
          <p>Future reservations released. Recheck at the next stop.</p>
        )}
        {s.travel ? (
          <h3>
            Next · {s.travel.to} at {time(s.travel.arrive)}
          </h3>
        ) : (
          !driver && (
            <button className="primary" onClick={() => act("next")}>
              Next driver <ArrowRight />
            </button>
          )
        )}
      </>
    );
  if (h || s.plan)
    return (
      <>
        <h2>
          <LockKeyhole />
          {hi ? "आरक्षित" : "Confirmed"} · {h?.pack || "Route"}
        </h2>
        {s.plan?.map((l) => (
          <p key={l.id}>
            {l.from} → {l.to} · {l.id} reserved {time(l.start)}–{time(l.end)}
          </p>
        ))}
        {h ? (
          <>
            <p>
              {hi ? "समाप्ति" : "Hold expires"} {time(h.until)}:
              {String(h.until % 60).padStart(2, "0")} IST · {h.until - s.time}s
            </p>
            {!driver && (
              <>
                <Scanner
                  label="Outgoing ID"
                  value={out}
                  set={scan}
                  sample={h.pack}
                />
                <Scanner
                  label="Returned ID"
                  value={ret}
                  set={capture}
                  sample={s.installed?.id || "NONE"}
                />
                <button
                  className="primary"
                  disabled={!out || !ret}
                  onClick={() =>
                    act("swap", { hold: h.id, scanned: out, returned: ret })
                  }
                >
                  Confirm exchange
                </button>
              </>
            )}
          </>
        ) : (
          !driver && (
            <button className="primary" onClick={() => act("checkin")}>
              Check in
            </button>
          )
        )}
        <button onClick={() => act("cancel")}>Cancel reservation</button>
      </>
    );
  if (!p)
    return (
      <>
        <h2>
          <Network />
          SwapChain ·{" "}
          {s.wait
            ? hi
              ? "प्रतीक्षा सूची"
              : "Waitlisted"
            : d.options.length
              ? hi
                ? "संभावित यात्रा"
                : "Conditional"
              : "No feasible route"}
        </h2>
        {!d.options.length && (
          <p>
            {hi
              ? "यहीं रुकें और ऑपरेटर से संपर्क करें।"
              : "No confirmed route. Stay here and contact the operator."}
          </p>
        )}
        {d.options.map((o, i) => (
          <div key={i}>
            <h3>
              {!i ? "Suggested · " : ""}
              {o.kind === "Wait"
                ? hi
                  ? "यहीं प्रतीक्षा करें · अनुमान"
                  : "Wait locally · estimate only"
                : o.legs.map((l) => l.from).join(" → ") + " → End"}{" "}
              · +{o.minutes} min
            </h3>
            {o.legs.map((l) => (
              <div className="leg" key={l.id}>
                {time(l.depart)} {l.from} → {time(l.arrive)} {l.to} ·{" "}
                {l.m / 1000} km · {l.id} · {l.wh} + {l.extra} Wh
              </div>
            ))}
            {o.legs.length > 0 && (
              <button
                className="primary"
                onClick={() => act("book", { index: i })}
              >
                {hi ? "मार्ग आरक्षित करें" : "Reserve route"} <ArrowRight />
              </button>
            )}
          </div>
        ))}
        <button onClick={() => act("wait")}>
          {s.wait
            ? hi
              ? "सूची से हटें"
              : "Leave waitlist"
            : hi
              ? "प्रतीक्षा सूची में जुड़ें"
              : "Join waitlist"}
        </button>
      </>
    );
  return (
    <>
      <div className="between">
        <span className="pill">
          <CheckCircle2 />
          {hi ? "सुझाया गया" : "Recommended pack"}
        </span>
        <small>
          <Activity />
          {d.reason === "SwapVerse" ? "SwapVerse" : "Core"}
        </small>
      </div>
      <div className="art">
        <div className="cell">
          <i />
          <i />
          <Zap fill="currentColor" />
          <b>{p.id}</b>
        </div>
      </div>
      <div className="hero">
        {p.slot} <span>/ {p.id}</span>
      </div>
      <p>
        {d.samples
          ? s.name === "V2" && p.id === "L"
            ? "Keeps S available for specialist vehicles."
            : p.wh === Math.min(...d.ranked.map((x) => x.wh))
              ? "Covers this trip and saves capacity for longer rides."
              : "Best forecast for upcoming requests."
          : d.reason === "Only eligible pack"
            ? "Only pack that clears every check."
            : d.reason + " · best fit"}
      </p>
      <div className="stats">
        {[
          [km(range), hi ? "अनुमानित दूरी" : "Est. range"],
          [km(d.n / d.rate), hi ? "आवश्यक दूरी" : "Buffered need"],
          [
            "+" + km(range - s.trip.m / 1000),
            hi ? "अतिरिक्त दूरी" : "Above trip",
          ],
        ].map(([n, l]) => (
          <div key={l}>
            <b>
              {n} <em>km</em>
            </b>
            <small>{l}</small>
          </div>
        ))}
      </div>
      <div className="margin">
        <ShieldCheck /> {km(range - d.n / d.rate)} km above reserve ·{" "}
        {fmt(p.wh)} Wh usable
      </div>
      {!driver && (
        <button className="primary" onClick={() => act("hold", { id: p.id })}>
          Hold pack {p.id}
          <ArrowRight />
        </button>
      )}
    </>
  );
}
function Evidence({ s, d, p }) {
  return (
    <details>
      <summary>
        Decision details &nbsp; · &nbsp; {d.reason}{" "}
        {d.samples ? " / " + d.samples + " scenarios" : ""}
      </summary>
      <p>
        {s.trip.m} m × {d.rate} Wh/km × 120 ÷ 100,000 ↑ = {fmt(d.n)} Wh ·{" "}
        {d.source} · {time(s.time)} IST
      </p>
      {d.samples > 0 && (
        <p>
          {s.name === "V2"
            ? "Four weighted futures · " + s.mix + "% specialist"
            : "14 prior days · hourly station samples + seeded 5,250 Wh request"}{" "}
          · Lead {km(p.served - d.ranked[1].served)} future serves. Ties use
          wait, then smallest sufficient energy and ID.
        </p>
      )}
      {d.ranked.map((x) => (
        <p key={x.id}>
          {x.id} · {x.wh} Wh{" "}
          {x.served != null &&
            "· " +
              km(x.served) +
              " expected serves · " +
              km(x.wait) +
              " min wait · outcomes (served : weight) " +
              JSON.stringify(x.distribution)}
        </p>
      ))}
      {d.local.map((x) => (
        <p key={x.id}>
          {x.id} ·{" "}
          {x.override == null
            ? x.rated +
              " × " +
              x.soc +
              "% × " +
              x.health +
              "% × " +
              x.delivery +
              "% = "
            : "Direct reading "}
          {x.wh} Wh · {x.reasons.map(explain).join(", ") || "Eligible"}
        </p>
      ))}
    </details>
  );
}
function Passport({ s, x, d, act }) {
  return (
    <>
      <h3>
        {x.slot} · {x.state} · {x.wh} usable Wh
      </h3>
      <p>
        Rated {x.rated} Wh · Charge {x.soc}% · Health {x.health}% · {x.cycles}{" "}
        cycles
      </p>
      <p>
        {x.families.join(" / ")} · {x.heavy ? "Heavy supported" : "Medium only"}{" "}
        · Clearance {x.clear ? "yes" : "missing"} ·{" "}
        {x.fault ? "Fault" : "No fault"}
      </p>
      <p>
        {d?.local
          .find((y) => y.id === x.id)
          ?.reasons.map(explain)
          .join(", ")}
      </p>
      <p>
        Sensor {time(x.at)} IST · {s.time - x.at}s ago{" "}
        {x.until ? " · until " + time(x.until) : ""}
      </p>
      {s.demo && (
        <div className="row">
          <button onClick={() => act("freeze", { id: x.id })}>
            {x.freeze ? "Resume" : "Freeze"} sensor
          </button>
          <button onClick={() => act("fault", { id: x.id })}>
            {x.fault ? "Clear" : "Inject"} fault
          </button>
        </div>
      )}
      <h3>History</h3>
      {s.events
        .filter((e) => e.message.includes(x.id))
        .map((e) => (
          <p key={e.version + e.message}>
            {time(e.time)} {e.message}
          </p>
        ))}
      <small>Simulated fixture · {s.name}</small>
    </>
  );
}
function Demo({ s, act, open }) {
  return !s.demo ? (
    <p>Demo controls disabled</p>
  ) : (
    <>
      <h3>
        {time(s.time)} IST · {s.running ? "Real time" : "Paused"}
      </h3>
      <div className="row wrap">
        <button onClick={() => act("clock", { running: !s.running })}>
          {s.running ? "Pause" : "Real time"}
        </button>
        {[1, 3, 7, 15, 60].map((m) => (
          <button key={m} onClick={() => act("clock", { sec: m * 60 })}>
            +{m}m
          </button>
        ))}
        {s.travel && (
          <button
            onClick={() => act("clock", { sec: s.travel.arrive - s.time })}
          >
            To arrival
          </button>
        )}
      </div>
      <h3>Reset simulated station</h3>
      {Object.entries(fixtures).map(([id, text]) => (
        <button
          className="fixture"
          key={id}
          onClick={async () => {
            if (
              confirm("Replace current demo with " + id + "?") &&
              (await act("reset", { id }))
            )
              open("");
          }}
        >
          <b>{id}</b>
          {text}
        </button>
      ))}
      <h3>Scenarios</h3>
      {s.name === "V2" && (
        <label>
          Specialist mix
          <select
            value={s.mix}
            onChange={(e) => act("mix", { mix: +e.target.value })}
          >
            {[0, 25, 50, 75, 100].map((n) => (
              <option key={n} value={n}>
                {n}%
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="row wrap">
        <button onClick={() => act("close", { id: "B" })}>
          {s.closed.includes("B") ? "Enable" : "Disable"} B
        </button>
        <button onClick={() => act("timeout")}>
          {s.timeout ? "Restore simulation" : "Force timeout"}
        </button>
        <button onClick={() => act("forecast")}>
          {s.noForecast ? "Enable" : "Disable"} forecast
        </button>
        {s.name === "W1" && (
          <button onClick={() => act("offlinePack")}>
            Remove installed pack and ETA
          </button>
        )}
      </div>
    </>
  );
}
function Operations({ s, act, open }) {
  const [filter, change] = useState("All"),
    t = s.transfer;
  return (
    <>
      <section>
        <div className="between">
          <h2>
            <Network />
            Gwalior · invented roads
          </h2>
          <select
            aria-label="Filter stations"
            value={filter}
            onChange={(e) => change(e.target.value)}
          >
            <option>All</option>
            <option>Shortage</option>
            <option>Open</option>
          </select>
        </div>
        <div className="road">
          {s.roads.map(([a, , m, sec]) => (
            <React.Fragment key={a}>
              <b>{a}</b>
              <span>
                {m / 1000} km · {sec / 60} min →
              </span>
            </React.Fragment>
          ))}
          <b>C</b>
        </div>
        {[...s.net]
          .sort((a, b) => Number(b.short) - Number(a.short))
          .filter(
            (n) =>
              filter === "All" ||
              (filter === "Shortage" ? n.short : !s.closed.includes(n.a)),
          )
          .map((n) => (
            <details key={n.a}>
              <summary>
                Station {n.a} ·{" "}
                {s.closed.includes(n.a)
                  ? "Closed"
                  : n.short
                    ? "Shortage"
                    : "Covered"}{" "}
                · Queue {n.queue} ·{" "}
                {n.counts
                  .map(
                    (c) =>
                      c.family +
                      " " +
                      c.stock +
                      " ready / " +
                      km(c.demand) +
                      " expected",
                  )
                  .join(" · ")}
              </summary>
              <p>14-day hourly mean · 08:00–20:00 · One charging port</p>
              <div className="row wrap">
                {n.packs.map((x) => (
                  <button key={x.id} onClick={() => open(x.id)}>
                    {x.id} · {x.wh} Wh · {x.fault ? "Fault" : x.state}
                    {x.state === "Charging" &&
                      (x.until
                        ? " · " + Math.ceil((x.until - s.time) / 60) + "m left"
                        : " · unknown ETA")}
                  </button>
                ))}
              </div>
            </details>
          ))}
      </section>
      <section className="transfer">
        <h2>
          <Box />
          Redistribution review
        </h2>
        {t ? (
          <>
            <p>
              {t.id} · {t.from} → {t.to} · {t.minutes} min · arrives by next
              hour, retains forecast plus one spare
            </p>
            <button onClick={() => act("transfer", { id: t.id })}>
              Approve transfer
            </button>
          </>
        ) : (
          <p>No transfer meets stock reserve and deadline.</p>
        )}
        {s.packs
          .filter((p) => p.state === "Transit")
          .map((p) => (
            <p key={p.id}>
              {p.id} in transit to {p.dest} until {time(p.until)}
            </p>
          ))}
      </section>
      <section className="audit">
        <h2>Audit history</h2>
        {s.events.map((e, i) => (
          <p key={i}>
            {time(e.time)} · v{e.version} · {e.message}
          </p>
        ))}
        <small>10:00 · Seeded {s.name}</small>
      </section>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
