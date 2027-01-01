import React, { useState, useEffect, useMemo } from "react";
import { Play, Pause, SkipForward, RotateCcw, Download } from "lucide-react";
import { defaults, replay, run, batch } from "./lab.js";
import { fixture } from "./engine.js";
const limits = {
  seed: 99999,
  mix: 100,
  horizon: 180,
  arrivals: 50,
  fleet: 40,
  faults: 100,
  ports: 8,
  compatible: 100,
  demand: 120,
};
const names = [
  "Random",
  "Highest charge",
  "Core",
  "Core + Verse",
  "All engines",
];
export default function Replay({ s }) {
  const [archive, setArchive] = useState([]),
    [version, select] = useState(0);
  useEffect(() => {
    fetch("/v1/replay")
      .then((r) => r.json())
      .then(setArchive)
      .catch(() => setArchive([]));
  }, [s.version]);
  const snapshot = archive.find((x) => x.version === version) || s;
  return (
    <>
      <label className="replay-source">
        Replay source{" "}
        <select value={version} onChange={(e) => select(+e.target.value)}>
          <option value="0">
            Live decision · V2 example if fewer than two eligible
          </option>
          {archive.map((x) => (
            <option key={x.version} value={x.version}>
              v{x.version} · {x.name} · Station {x.station} ·{" "}
              {new Date(x.time * 1000).toISOString().slice(11, 16)} IST
            </option>
          ))}
        </select>
      </label>
      <Comparison
        s={snapshot}
        d={snapshot.decision}
        key={snapshot.name + "-" + snapshot.mix + "-" + version}
      />
    </>
  );
}
function Comparison({ s, d }) {
  const [c, update] = useState({ ...defaults, mix: s.mix }),
    [index, choose] = useState(0),
    [step, seek] = useState(0),
    [speed, setSpeed] = useState(1),
    [playing, play] = useState(false),
    [report, save] = useState(null);
  const live = d?.ranked.length >= 2 && !s.hold;
  const stock = live
    ? d.local.filter(
        (p) =>
          p.state === "Ready" &&
          !p.fault &&
          p.clear &&
          !p.reasons.includes("STALE"),
      )
    : fixture("V2").packs.filter((p) => p.station === "A");
  const ids = live ? d.ranked.map((x) => x.id) : ["S", "L"];
  const first = ids[index] || ids[0],
    other = ids.find((x) => x !== first);
  const logs = [first, other].map((id) =>
    replay(c, stock, id, live && s.name === "D17"),
  );
  const times = [...new Set(logs.flatMap((log) => log.map((x) => x.min)))].sort(
    (a, b) => a - b,
  );
  const minute = times[step] ?? times.at(-1);
  const rows = useMemo(() => run(c), [c]);
  useEffect(() => {
    if (playing) {
      if (step >= times.length - 1) {
        play(false);
        return;
      }
      const t = setTimeout(() => seek(step + 1), 1000 / speed);
      return () => clearTimeout(t);
    }
  }, [playing, step, speed, times.length]);
  function reset() {
    play(false);
    seek(0);
  }
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            { config: c, stock, first, other, logs, rows, report },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    a.download = "swapsense.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  };
  const current = logs.map((l) => l.filter((x) => x.min <= minute).at(-1));
  return (
    <>
      <section>
        <div className="between">
          <h2>{live ? s.name : "V2"} · paired futures</h2>
          <div className="row wrap">
            <select
              aria-label="First pack"
              value={first}
              onChange={(e) => {
                choose(ids.indexOf(e.target.value));
                reset();
              }}
            >
              {ids.map((id) => (
                <option value={id} key={id}>
                  Give {id}
                </option>
              ))}
            </select>
            <button onClick={() => play(!playing)}>
              {playing ? <Pause /> : <Play />}
              {playing ? "Pause" : "Play"}
            </button>
            <button
              className="step-replay"
              disabled={step >= times.length - 1}
              onClick={() => {
                play(false);
                seek(step + 1);
              }}
            >
              <SkipForward />
              Step
            </button>
            <button aria-label="Restart" onClick={reset}>
              <RotateCcw />
            </button>
            <select
              value={speed}
              aria-label="Speed"
              onChange={(e) => setSpeed(+e.target.value)}
            >
              {[1, 2, 4].map((x) => (
                <option value={x} key={x}>
                  {x}×
                </option>
              ))}
            </select>
          </div>
        </div>
        <p>
          +{minute} min · Same arrivals and faults.{" "}
          {current[0].served !== current[1].served
            ? "Compare retained packs below against the same request."
            : "Equal service so far."}
        </p>
        <div className="timelines">
          {logs.map((log, i) => (
            <article key={i}>
              <h2>Issue {[first, other][i]}</h2>
              <p>
                {current[i].served} future served · {current[i].pending} waiting
                · {current[i].wait} min total
              </p>
              <b>Ready · {current[i].stock.join(", ") || "None"}</b>
              <small>
                {stock
                  .filter((x) => x.id !== [first, other][i])
                  .map(
                    (x) =>
                      x.id + " · " + x.wh + " Wh · " + x.families.join("/"),
                  )
                  .join(" | ")}
              </small>
              {log
                .filter((x) => x.min <= minute)
                .map((x) => (
                  <p className="leg" key={x.min}>
                    +{x.min}m ·{" "}
                    {x.now
                      .map((e) =>
                        e.fault
                          ? "Fault " + e.fault
                          : e.family + " " + e.wh + " Wh",
                      )
                      .join(", ") || "Stock update"}{" "}
                    →{" "}
                    {x.issued.join(", ") ||
                      (x.pending
                        ? "No compatible ready pack with enough Wh"
                        : "—")}
                  </p>
                ))}
            </article>
          ))}
        </div>
      </section>
      <section>
        <div className="between">
          <h2>Comparison lab</h2>
          <button onClick={download}>
            <Download />
            Export JSON
          </button>
        </div>
        <p>
          Separate synthetic fleet · {c.arrivals} journeys · deadline +
          {c.horizon + 120} min · seed {c.seed}
        </p>
        <div className="controls">
          {Object.keys(c).map((k) => (
            <label key={k}>
              {{
                mix: "Specialist %",
                horizon: "Horizon min",
                faults: "Fault %",
                compatible: "Dual-fit %",
                demand: "Demand km",
              }[k] || k}
              <input
                type="number"
                min="0"
                max={limits[k]}
                value={c[k]}
                onChange={(e) => {
                  reset();
                  save(null);
                  update({
                    ...c,
                    [k]: Math.min(
                      limits[k],
                      Math.max(
                        { fleet: 4, horizon: 10, arrivals: 1, demand: 10 }[k] ||
                          0,
                        Math.floor(+e.target.value),
                      ),
                    ),
                  });
                }}
              />
            </label>
          ))}
        </div>
        <div style={{ overflow: "auto" }}>
          <table>
            <thead>
              <tr>
                {[
                  "Policy",
                  "Complete",
                  "Unserved",
                  "En route",
                  "Interrupted",
                  "Stops",
                  "Wait m",
                  "Detour m",
                  "Usage spread",
                ].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ result: r }, i) => (
                <tr key={i}>
                  <td>
                    {r.policy} · {names[i]}
                  </td>
                  {[
                    "completed",
                    "unserved",
                    "inProgress",
                    "interrupted",
                    "stops",
                    "wait",
                    "detour",
                    "spread",
                  ].map((k) => (
                    <td key={k}>{r[k]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Completed Δ · D − C{" "}
          {rows[3].result.completed - rows[2].result.completed} · E − D{" "}
          {rows[4].result.completed - rows[3].result.completed}
        </p>
        <button onClick={() => save(batch(c))}>Run 30 paired seeds</button>
        {report?.deltas.map((a, i) => (
          <p key={i}>
            {i ? "E − D" : "D − C"} · {a.filter((x) => x > 0).length} wins /{" "}
            {a.filter((x) => !x).length} ties / {a.filter((x) => x < 0).length}{" "}
            losses
          </p>
        ))}
      </section>
    </>
  );
}
