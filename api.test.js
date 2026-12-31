import test from "node:test";
import assert from "node:assert/strict";
import { harness } from "./harness.js";
test("two clients, restart, gates, expiry and receipts", () =>
  harness(async ({ read, post, restart }) => {
    const s = await read(),
      hold = () => post(s, "hold", { id: "B2" });
    assert.deepEqual(
      (await Promise.all([hold(), hold()])).map((x) => x.status).sort(),
      [200, 409],
    );
    await restart();
    const h = await read(),
      data = { hold: h.hold.id, scanned: "B2", returned: "R3" };
    for (const bad of [{ scanned: "B1" }, { returned: "R4" }])
      assert.equal((await post(h, "swap", { ...data, ...bad })).status, 422);
    for (let i = 0; i < 2; i++)
      assert.equal((await post(h, "swap", data, "retry")).receipts.length, 1);
    assert.equal((await post(h, "swap", data)).status, 409);
    const reset = async (id) => post(await read(), "reset", { id });
    for (const op of ["fault", "clock", "freeze"]) {
      let state = await post(await reset("D17"), "hold", { id: "B2" });
      const hold = state.hold.id;
      state = await post(state, op, { id: "B2", sec: 121 });
      if (op === "freeze") {
        state = await post(state, "clock", { sec: 121 });
        assert.equal(state.decision.ranked[0].id, "B1");
      }
      assert.equal(
        (await post(state, "swap", { ...data, hold })).status,
        op === "fault" ? 409 : 410,
      );
    }
    let route = await reset("C150");
    assert.equal((await post(route, "book", { index: 4 })).status, 409);
    assert.ok((await read()).packs.every((p) => !p.owner));
    route = await post(route, "book", { index: 0 });
    assert.equal(route.plan.length, 2);
    route = await post(route, "close", { id: "B" });
    assert.ok(route.packs.every((p) => !p.owner));
    assert.equal(route.decision.options.length, 0);
    let w = await reset("W1");
    w = await post(w, "clock", { sec: 420 });
    assert.equal(w.decision.ranked[0].id, "W");
    const a = await reset("D17");
    const t = await post(a, "transfer", {
      role: "Operations",
      id: a.transfer.id,
    });
    assert.equal(t.packs.find((p) => p.id === a.transfer.id).station, "Road");
    assert.equal(
      (await post(t, "clock", { sec: 900 })).packs.find(
        (p) => p.id === a.transfer.id,
      ).station,
      a.transfer.to,
    );
  }));
test("drive C150 with two checked windows and three owned exchanges", () =>
  harness(async ({ read, post }) => {
    let s = await post(await read(), "reset", { id: "C150" });
    s = await post(s, "book", { index: 0 });
    for (const [i, sec] of [7800, 6300, 4500].entries()) {
      if (i) s = await post(s, "checkin");
      assert.equal(s.hold.pack, "P" + (i + 1));
      s = await post(s, "swap", {
        hold: s.hold.id,
        scanned: s.hold.pack,
        returned: i ? "P" + i : "R3",
      });
      assert.equal(s.status, 200);
      s = await post(s, "clock", { sec });
    }
    assert.equal(s.receipts.length, 3);
    assert.equal(s.done, true);
    assert.equal(s.time, 54600);
  }));
test("historical replay, stale readings, waiting, expiry and fallback", () =>
  harness(async ({ url, read, post }) => {
    let s = await read();
    const initial = s.version;
    s = await post(s, "timeout");
    assert.equal(s.decision.reason, "SIM_TIMEOUT");
    s = await post(s, "freeze", { id: "B2" });
    s = await post(s, "clock", { sec: 121 });
    assert.deepEqual(s.decision.local[1].reasons, ["STALE"]);
    const archive = await (await fetch(url + "/v1/replay")).json();
    assert.equal(
      archive.find((x) => x.version === initial).decision.ranked[0].id,
      "B2",
    );
    s = await post(s, "reset", { id: "W1" });
    s = await post(s, "offlinePack");
    assert.equal(s.decision.options.length, 0);
    s = await post(s, "wait", { role: "Driver" });
    assert.ok(s.wait);
    s = await post(s, "reset", { id: "C150" });
    s = await post(s, "book", { index: 0 });
    s = await post(s, "swap", {
      hold: s.hold.id,
      scanned: "P1",
      returned: "R3",
    });
    s = await post(s, "fault", { id: "P2" });
    assert.ok(!s.plan);
    s = await post(s, "clock", { sec: 7800 });
    assert.equal(s.station, "B");
    assert.equal(s.trip.m, 85000);
    assert.equal(s.installed.wh, 1000);
    assert.equal(s.decision.options.length, 0);
  }));
