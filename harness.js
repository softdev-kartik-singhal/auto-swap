import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
export async function harness(run) {
  const DB = mkdtempSync(tmpdir() + "/swap-") + "/demo.sqlite",
    PORT = 20000 + (process.pid % 20000),
    url = "http://127.0.0.1:" + PORT;
  let child;
  async function restart() {
    if (child) {
      child.kill();
      await once(child, "exit");
    }
    child = spawn(process.execPath, ["server.js"], {
      env: { ...process.env, DB, PORT },
    });
    child.stderr.pipe(process.stderr);
    await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit").then(() => {
        throw Error("Startup failed");
      }),
    ]);
  }
  const read = async () => (await fetch(url + "/v1/state")).json();
  const post = async (s, op, data = {}, key = crypto.randomUUID()) => {
    const r = await fetch(url + "/v1/action", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify({
        op,
        driver: s.driver,
        station: s.station,
        version: s.version,
        role: "Operator",
        ...data,
      }),
    });
    return { status: r.status, ...(await r.json()) };
  };
  try {
    await restart();
    await run({ url, read, post, restart });
  } finally {
    child?.kill();
  }
}
