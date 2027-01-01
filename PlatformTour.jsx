import React, { useEffect, useRef, useState } from "react";
import {
  Zap,
  Play,
  Pause,
  X,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  ScanLine,
  MapPin,
  RotateCcw,
  Truck,
  Clock3,
} from "lucide-react";
import { fixture } from "./engine.js";
import { describe, transition } from "./simulation.js";
import { batch, defaults, replay } from "./lab.js";

const transfer = describe(fixture(), true).transfer;
const chapters = [
  [
    "Operator",
    "A 70 km trip starts here",
    "Rajesh scans his driver ID at station A. Check his vehicle and load before choosing a battery.",
    "Open the cabinet",
  ],
  [
    "Operator",
    "Which battery would you give him?",
    "A01 is a physical slot. B1 is the removable battery inside it. Select a slot to see whether it qualifies.",
    "See the range",
  ],
  [
    "Operator",
    "How much range is left?",
    "The reserve is part of the extra range. Switch the load to see why a different pack wins.",
    "Hold the pack",
  ],
  [
    "Operator",
    "One pack, one handover",
    "Match the outgoing ID and the driver’s return. The hold protects this pack from another operator for two minutes.",
    "Confirm exchange",
  ],
  [
    "Operator",
    "Same slot, different battery",
    "The returned pack must pass inspection and charge before it can be issued again. Try advancing the clock.",
    "Show the driver view",
  ],
  [
    "Driver",
    "What if one pack can’t finish?",
    "For a 150 km trip, SwapChain checks every leg. Booking secures specific packs for the afternoon, beyond the initial two-minute hold.",
    "Reserve the route",
  ],
  [
    "Driver",
    "Two stops are reserved",
    "The driver sees the same reservations as the operator. Try closing B before departure to see how the system handles a broken route.",
    "Compare waiting",
  ],
  [
    "Driver",
    "Wait here or take a detour?",
    "A charging estimate is not a reservation. Join the waitlist, then move the clock forward to check the actual stock.",
    "View the network",
  ],
  [
    "Operations",
    "Move stock before a shortage",
    "Compare ready packs with hourly demand. Approve a transfer only when the donor keeps a spare and delivery can arrive on time.",
    "Approve transfer",
  ],
  [
    "Operations",
    "Follow the pack to arrival",
    "Stock in transit belongs to neither cabinet. Advance the clock to see when the receiving station can issue the pack.",
    "Replay a decision",
  ],
  [
    "Replay",
    "Save the specialist connector",
    "S fits both vehicle types. L fits only flexible vehicles. Change the chance of a specialist arriving to see when the preferred choice flips.",
    "Compare both choices",
  ],
  [
    "Replay",
    "One arrival, two outcomes",
    "At 10:05 the same specialist requests 4,000 Wh in both branches. Compare what happens after the first battery leaves.",
    "Run the comparison",
  ],
  [
    "Replay",
    "Did more journeys finish?",
    "Compare five policies against the same 30 demand seeds. Count completed journeys by the deadline, including all intermediate swaps.",
    "Return to my station",
  ],
];
const sections = [0, 5, 8, 10];
const clock = (t) => new Date(t * 1000).toISOString().slice(11, 16);
const fmt = (n) => Number(n.toFixed(2)).toLocaleString("en-US");
function change(s, op, data = {}) {
  const state = structuredClone(s);
  return transition(
    state,
    {
      op,
      role: op === "transfer" ? "Operations" : "Operator",
      station: s.station,
      version: s.version,
      driver: s.driver,
      ...data,
    },
    true,
    describe(state, true).decision,
  );
}
function scene(i, heavy) {
  let s = fixture(
    i === 5 || i === 6 ? "C150" : i === 7 ? "W1" : i >= 10 ? "V2" : "D17",
  );
  if (heavy && i >= 2 && i <= 4)
    s = change(s, "trip", { ...s.trip, load: "Heavy" });
  if (i === 3 || i === 4) {
    const id = describe(s, true).decision.ranked[0].id;
    s = change(s, "hold", { id });
    if (i === 4)
      s = change(s, "swap", {
        hold: s.hold.id,
        scanned: id,
        returned: s.installed.id,
      });
  }
  if (i === 6) s = change(s, "book", { index: 0 });
  if (i === 9) s = change(s, "transfer", { id: describe(s, true).transfer.id });
  return s;
}
export default function PlatformTour({ exit, auto = false }) {
  const dialog = useRef(null),
    body = useRef(null);
  const [i, go] = useState(0),
    [playing, play] = useState(auto),
    [heavy, load] = useState(false);
  const [role, title, copy, next] = chapters[i];
  function jump(n) {
    if (n >= chapters.length) {
      exit();
      return;
    }
    go(Math.max(0, n));
  }
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (playing) body.current.scrollTop = 0;
    if (playing) {
      const timer = setTimeout(() => {
        if (i === chapters.length - 1) play(false);
        else go(i + 1);
      }, 9000);
      return () => clearTimeout(timer);
    }
  }, [i, playing]);
  useEffect(() => {
    body.current.scrollTop = 0;
  }, [i]);
  return (
    <dialog
      aria-label="Platform tour"
      ref={dialog}
      className="platform"
      onCancel={exit}
      onKeyDown={(e) => {
        if (e.target.tagName === "INPUT") return;
        if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
          e.preventDefault();
          play(false);
          jump(i + (e.key === "ArrowLeft" ? -1 : 1));
        }
      }}
    >
      <div className="pt-top between">
        <strong className="row">
          <span className="logo">
            <Zap fill="currentColor" />
          </span>
          SwapSense <span> / Platform tour</span>
        </strong>
        <div className="row">
          <button onClick={() => play(!playing)}>
            {playing ? <Pause /> : <Play />}
            {playing ? "Pause" : "Autoplay"}
          </button>
          <button aria-label="Exit tour" onClick={exit}>
            <X />
          </button>
        </div>
      </div>
      <div className="pt-tabs">
        {sections.map((start, j) => (
          <button
            key={start}
            aria-pressed={chapters[start][0] === role}
            onClick={() => {
              play(false);
              jump(start);
            }}
          >
            0{j + 1} <span>{chapters[start][0]}</span>
          </button>
        ))}
      </div>
      <div ref={body} className="pt-body">
        <div className="pt-layout">
          <div className="pt-copy" aria-live="polite">
            <div className="kicker">
              <span className="dot" /> {role} · {i + 1} of {chapters.length}
            </div>
            <h1>{title}</h1>
            <p>{copy}</p>
            <small>Practice mode · Your station stays separate</small>
          </div>
          <div
            className="pt-stage"
            key={i}
            onClick={() => play(false)}
            onChange={() => play(false)}
          >
            <Stage {...{ i, heavy, load, playing }} />
          </div>
        </div>
      </div>
      <div className="pt-progress">
        <i style={{ width: (100 * (i + 1)) / chapters.length + "%" }} />
      </div>
      <div className="pt-bottom between">
        <button
          disabled={!i}
          onClick={() => {
            play(false);
            jump(i - 1);
          }}
        >
          <ArrowLeft /> Back
        </button>
        <button
          className="pt-restart"
          aria-label="Restart tour"
          onClick={() => {
            play(false);
            load(false);
            jump(0);
          }}
        >
          <RotateCcw /> Restart
        </button>
        <button
          className="pt-next"
          onClick={() => {
            play(false);
            jump(i + 1);
          }}
        >
          {next}
          <ArrowRight />
        </button>
      </div>
    </dialog>
  );
}
function Stage({ i, heavy, load, playing }) {
  const [s, set] = useState(() => scene(i, heavy)),
    [id, pick] = useState(null),
    [scans, scan] = useState([]),
    [report] = useState(() => (i === 12 ? batch(defaults) : null));
  useEffect(() => {
    if (!playing) return;
    const timers = [];
    function after(ms, fn) {
      timers.push(setTimeout(fn, ms));
    }
    if (i === 1) {
      after(1800, () => pick("B3"));
      after(5200, () => pick("B2"));
    }
    if (i === 2) {
      after(3800, () => {
        const l = s.trip.load === "Medium" ? "Heavy" : "Medium";
        load(l === "Heavy");
        set(change(s, "trip", { ...s.trip, load: l }));
      });
    }
    if (i === 3) {
      after(2000, () => scan([s.hold.pack]));
      after(4400, () => scan([s.hold.pack, s.installed.id]));
    }
    if (i === 4 && r.until)
      after(4000, () => set(change(s, "clock", { sec: r.until - s.time })));
    if (i === 6 && s.hold)
      after(4500, () => set(change(s, "close", { id: "B" })));
    if (i === 7 && !p) {
      if (!s.wait) after(1800, () => set(change(s, "wait")));
      after(5100, () =>
        set((current) => change(current, "clock", { sec: 420 })),
      );
    }
    if (i === 9 && truck.until)
      after(4200, () => set(change(s, "clock", { sec: truck.until - s.time })));
    if (i === 10)
      after(4200, () => set(change(s, "mix", { mix: s.mix >= 50 ? 25 : 75 })));
    return () => timers.forEach(clearTimeout);
  }, [playing, i]);
  const v = describe(s, true),
    d = v.decision,
    p = d?.ranked[0],
    selected = d?.local.find((x) => x.id === id);
  const act = (op, data) => set(change(s, op, data));
  const receipt = s.receipts[0],
    r = s.packs.find((x) => x.id === receipt?.in);
  const range = p?.wh / d?.rate,
    trip = s.trip.m / 1000,
    buffer = d?.n / d?.rate;
  const truck = s.packs.find((x) => x.id === transfer.id);
  return (
    <section>
      <div className="between pt-label">
        <b>
          {i === 12 ? "30 seeds" : s.name} ·{" "}
          {
            [
              "Driver check-in",
              "Battery cabinet",
              "SwapSense Core",
              "Handover",
              "Receipt",
              "SwapChain",
              "Booking",
              "Local wait",
              "Stock review",
              "Delivery",
              "SwapVerse",
              "Paired replay",
              "Comparison lab",
            ][i]
          }
        </b>
        <small>
          <Clock3 />
          {clock(s.time)} IST
        </small>
      </div>
      {i === 0 && (
        <>
          <div className="person">
            <b>{s.driver}</b>
            <div>
              <strong>Rajesh Kumar</strong>
              <small>Electric three-wheeler · {s.trip.family}</small>
            </div>
            <ScanLine />
          </div>
          <div className="pt-number">{trip} km</div>
          <p>
            {s.trip.load} load · {d.rate} Wh/km
          </p>
          <div className="pt-note">
            Trip energy {fmt(trip * d.rate)} Wh + 20% reserve ={" "}
            <b>{fmt(d.n)} Wh required</b>
          </div>
        </>
      )}
      {i === 1 && (
        <>
          <div className="pt-packs">
            {d.local.map((x) => (
              <button
                key={x.id}
                aria-pressed={x.id === id}
                onClick={() => pick(x.id)}
              >
                <b>{x.slot}</b>
                <span>{x.id}</span>
                <small>{fmt(x.wh)} Wh</small>
              </button>
            ))}
          </div>
          <div className="pt-note" role="status">
            {!selected
              ? "Select a battery. Two of these five can cover the trip."
              : selected.slot +
                " · " +
                selected.id +
                " — " +
                (selected.fault
                  ? "Fault reported. Release blocked."
                  : selected.state === "Held"
                    ? "Held for another driver."
                    : selected.wh < d.n
                      ? fmt(d.n - selected.wh) + " Wh short of the requirement."
                      : selected.id === p.id
                        ? "Recommended. It covers the trip and preserves B1 for longer journeys."
                        : "Eligible, but this is the only pack that covers the upcoming 5,250 Wh request.")}
          </div>
        </>
      )}
      {i === 2 && (
        <>
          <div className="seg">
            {["Medium", "Heavy"].map((l) => (
              <button
                key={l}
                aria-pressed={s.trip.load === l}
                onClick={() => {
                  load(l === "Heavy");
                  act("trip", { ...s.trip, load: l });
                }}
              >
                {l}
              </button>
            ))}
          </div>
          <p>
            Slot {p.slot} · Pack {p.id} · {d.rate} Wh/km
          </p>
          <div className="pt-number">{fmt(range)} km</div>
          <div className="pt-range">
            {[trip, buffer - trip, range - buffer].map((n, k) => (
              <i key={k} style={{ width: (100 * n) / range + "%" }} />
            ))}
          </div>
          <div className="pt-key">
            <span>Trip {trip} km</span>
            <span>Reserve {fmt(buffer - trip)} km</span>
            <span>Surplus {fmt(range - buffer)} km</span>
          </div>
          <p className="pt-note">
            {fmt(range - trip)} km beyond the trip includes the{" "}
            {fmt(buffer - trip)} km reserve. That leaves {fmt(range - buffer)}{" "}
            km beyond the reserve.
          </p>
        </>
      )}
      {i === 3 && (
        <>
          <h2>
            Pack {s.hold.pack} held until {clock(s.hold.until)}
          </h2>
          {[s.hold.pack, s.installed.id].map((x, j) => (
            <button
              key={x}
              className="pt-scan"
              aria-pressed={scans.includes(x)}
              onClick={() => scan([...scans, x])}
            >
              {scans.includes(x) ? <CheckCircle2 /> : <ScanLine />}
              {scans.includes(x) ? "Matched" : "Sample scan"} ·{" "}
              {j ? "Return" : "Outgoing"} {x}
            </button>
          ))}
          <small>
            Next uses the matching sample IDs to demonstrate confirmation.
          </small>
        </>
      )}
      {i === 4 && (
        <>
          <h2>
            <CheckCircle2 />
            Exchange {receipt.id} complete
          </h2>
          <div className="pt-number">{r.slot}</div>
          <p>
            Issued {receipt.out} → Received {receipt.in}
          </p>
          <div role="status" className="pt-note">
            {r.id} · {r.state} · {fmt(r.wh)} Wh
          </div>
          {r.until && (
            <button onClick={() => act("clock", { sec: r.until - s.time })}>
              Advance to {clock(r.until)}
            </button>
          )}
        </>
      )}
      {i === 5 && (
        <>
          <h2>
            {trip} km · {fmt(d.n)} Wh needed
          </h2>
          {d.options[0].legs.map((l) => (
            <div className="pt-leg" key={l.id}>
              <MapPin />
              <div>
                <b>
                  {l.from} → {l.to} · {l.m / 1000} km
                </b>
                <small>
                  {clock(l.depart)} – {clock(l.arrive)} · {fmt(l.wh)} Wh
                  required
                </small>
              </div>
              <strong>+{l.extra} Wh</strong>
            </div>
          ))}
          <small>Each surplus already accounts for the reserve.</small>
        </>
      )}
      {i === 6 && (
        <>
          {s.hold ? (
            <>
              <h2>Confirmed · {s.hold.pack} held at A</h2>
              {s.plan.map((l) => (
                <p className="pt-note" key={l.id}>
                  {l.from} · {l.id} reserved {clock(l.start)} – {clock(l.end)}
                </p>
              ))}
            </>
          ) : (
            <p role="status" className="pt-note">
              B is closed. All holds released. No confirmed route. Stay at A and
              contact the operator.
            </p>
          )}
          <button
            onClick={() =>
              set(s.hold ? change(s, "close", { id: "B" }) : scene(i, heavy))
            }
          >
            {s.hold ? "Close station B" : "Restore booking"}
          </button>
        </>
      )}
      {i === 7 && (
        <>
          {p ? (
            <>
              <h2>
                <CheckCircle2 />
                Pack {p.id} ready
              </h2>
              <p>
                Now eligible at {p.slot} · {fmt(p.wh)} Wh
              </p>
            </>
          ) : (
            <>
              {d.options.map((o) => (
                <div className="pt-leg" key={o.kind}>
                  <b>{o.kind === "Wait" ? "Wait at A" : "Detour via B"}</b>
                  <strong>+{o.minutes} min</strong>
                </div>
              ))}
              <button
                className="primary"
                onClick={() =>
                  s.wait ? act("clock", { sec: 420 }) : act("wait")
                }
              >
                {s.wait ? "Advance 7 minutes" : "Join waitlist"}
              </button>
            </>
          )}
        </>
      )}
      {i === 8 && (
        <>
          {v.net.map((n) => (
            <div className="pt-leg" key={n.a}>
              <b>Station {n.a}</b>
              <div>
                {n.counts.map((c) => (
                  <small key={c.family}>
                    {c.family} · {c.stock} ready / {fmt(c.demand)} expected
                  </small>
                ))}
              </div>
              <strong>{n.short ? "Shortage" : "Covered"}</strong>
            </div>
          ))}
          <p className="pt-note">
            Proposed · {transfer.id} from {transfer.from} to {transfer.to} in{" "}
            {transfer.minutes} min
          </p>
        </>
      )}
      {i === 9 && (
        <>
          <h2>
            <Truck /> Transfer approved · {truck.id}
          </h2>
          <div className="road">
            <b>{transfer.from}</b>
            <span>
              {truck.state === "Transit" ? "In transit" : "Delivered"} →
            </span>
            <b>{transfer.to}</b>
          </div>
          {truck.until ? (
            <button onClick={() => act("clock", { sec: truck.until - s.time })}>
              Advance {transfer.minutes} minutes
            </button>
          ) : (
            <p className="pt-note">
              {truck.id} arrived at station {truck.station} · {truck.state}
            </p>
          )}
        </>
      )}
      {i === 10 && (
        <>
          <label>
            Specialist demand · {s.mix}%
            <input
              aria-label="Specialist demand"
              type="range"
              min="0"
              max="100"
              step="5"
              value={s.mix}
              onChange={(e) => act("mix", { mix: +e.target.value })}
            />
          </label>
          {d.ranked.map((x) => (
            <div key={x.id} className="pt-leg">
              <b>Give {x.id}</b>
              <strong>{fmt(x.served)} expected future serves</strong>
            </div>
          ))}
          <p className="pt-note">
            Choose {p.id} now.{" "}
            {s.mix === 50
              ? "At a tie the smaller sufficient pack wins."
              : "This preserves " + d.ranked[1].id + " for the next driver."}
          </p>
        </>
      )}
      {i === 11 && (
        <>
          {" "}
          {["S", "L"].map((first) => {
            const row = replay(
              { ...defaults, arrivals: 1, mix: 100, faults: 0 },
              d.local,
              first,
            ).at(-1);
            return (
              <div key={first} className="pt-leg">
                <div>
                  <b>Give {first} first</b>
                  <small>
                    Keep{" "}
                    {first === "S"
                      ? "L · flexible only"
                      : "S · both connectors"}
                  </small>
                </div>
                <strong>
                  {row.pending
                    ? "Specialist waits"
                    : "Served by " + row.issued[0]}
                </strong>
              </div>
            );
          })}
          <p className="pt-note">
            This branch tests a specialist arrival. A different demand mix can
            reverse the decision.
          </p>
        </>
      )}
      {i === 12 && (
        <>
          {[
            "Random",
            "Highest charge",
            "Core",
            "Core + Verse",
            "All three engines",
          ].map((name, j) => (
            <div key={name} className="pt-leg">
              <b>{name}</b>
              <strong>
                {report.rows.reduce((a, row) => a + row[j].completed, 0)} /{" "}
                {report.rows.length * defaults.arrivals}
              </strong>
            </div>
          ))}
          <small>
            Seed {defaults.seed} onward · simulated results. Open Replay to
            adjust inputs and export the full comparison.
          </small>
        </>
      )}
    </section>
  );
}
