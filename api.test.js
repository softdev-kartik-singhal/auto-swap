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
