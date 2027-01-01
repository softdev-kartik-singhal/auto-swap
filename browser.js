import { chromium } from "playwright";
import { harness } from "./harness.js";
import assert from "node:assert/strict";
await harness(async ({ url, read }) => {
  const browser = await chromium.launch({
    channel: process.env.CHROME || "chrome",
  });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(4500);
    const errors = [];
    page.on("console", (m) => {
      if (
        m.type() === "error" &&
        !m.text().includes("ERR_INTERNET_DISCONNECTED")
      )
        errors.push(m.text());
    });
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.message);
    });
    page.on("response", (r) => {
      if (r.status() >= 500) errors.push(r.url());
    });
    page.on("dialog", (d) => d.accept());
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const see = (text) =>
      page.getByText(text, { exact: false }).first().waitFor();
    const demo = () => page.locator(".demo").click();
    async function reset(id) {
      await demo();
      await page.locator(".fixture").filter({ hasText: id }).click();
      await page.locator("dialog").waitFor({ state: "hidden" });
    }
    async function size(width, height, name) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name + " overflow",
      );
      await page.screenshot({ path: "docs/" + name + ".png", fullPage: true });
    }
    await page.goto(url);
    await see("86.64");
    await page.keyboard.press("Tab");
    assert.equal(
      await page.evaluate(() => document.activeElement.tagName),
      "BUTTON",
    );
    await size(1440, 900, "desk");
    await size(1280, 720, "laptop");
    async function present(mobile) {
      const before = await read();
      await click("Platform tour");
      const tour = page.getByRole("dialog", { name: "Platform tour" });
      const next = () => tour.locator(".pt-next").click();
      await click("Autoplay");
      await click("Pause");
      await next();
      await tour.locator(".pt-packs button").nth(2).click();
      await see("100 Wh short of the requirement");
      await next();
      await tour.getByRole("button", { name: "Heavy" }).click();
      await tour.getByText("107.69 km", { exact: true }).waitFor();
      await page.screenshot({
        path: "docs/tour" + (mobile ? "-mobile" : "") + ".png",
      });
      await next();
      await click("Sample scan · Outgoing B1");
      await click("Sample scan · Return R3");
      await next();
      await see("Issued B1");
      await tour.getByText("Advance to", { exact: false }).click();
      await tour.getByText(/R3 · Charging/).waitFor();
      await next();
      await tour.getByText("150 km", { exact: false }).first().waitFor();
      await next();
      await click("Close station B");
      await see("All holds released");
      await next();
      await click("Join waitlist");
      await click("Advance 7 minutes");
      await see("Pack W ready");
      await next();
      await next();
      await click("Advance 15 minutes");
      await see("arrived at station");
      await next();
      await tour.getByLabel("Specialist demand").fill("25");
      await see("Choose S now");
      await next();
      await see("Specialist waits");
      await see("Served by S");
      await next();
      await see("All three engines");
      assert.ok(await tour.evaluate((el) => el.scrollWidth <= el.clientWidth));
      await next();
      await tour.waitFor({ state: "hidden" });
      assert.equal((await read()).version, before.version);
    }
    await present(false);
    const guideNext = async () => {
      await page.locator(".driver-popover-next-btn").click();
      await page.waitForTimeout(350);
    };
    await click("Start guide");
    await guideNext();
    await guideNext();
    await page.locator(".answers button").first().click();
    await see("It fits");
    await page.locator(".answers button").last().click();
    await see("Correct!");
    await page.waitForTimeout(400);
    await page.screenshot({ path: "docs/guide.png" });
    await page.keyboard.press("Escape");
    await page.locator(".sense-tour").waitFor({ state: "hidden" });
    await size(390, 844, "mobile");
    await click("Start guide");
    for (let i = 0; i < 8; i++) {
      await page.locator(".sense-tour").waitFor();
      const box = await page.locator(".sense-tour").boundingBox();
      assert.ok(
        box.x >= 0 &&
          box.x + box.width <= 390 &&
          box.y >= 0 &&
          box.y + box.height <= 845,
        JSON.stringify(box),
      );
      await guideNext();
    }
    await page.locator(".sense-tour").waitFor({ state: "hidden" });
    assert.equal((await read()).version, 1);
    await click("V2 Future demand");
    await see("Hold pack L");
    await click("D17 Normal swap");
    await see("Hold pack B2");
    await page.evaluate(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException("Camera denied", "NotAllowedError");
      };
    });
    await click("Scan ID");
    await click("Scan Driver ID");
    await see("Camera unavailable");
    await click("Sample scan · D17");
    await page.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 480;
      const qr = new Image();
      qr.src = "/qr.svg";
      await qr.decode();
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, 480, 480);
      ctx.drawImage(qr, 80, 80, 320, 320);
      setInterval(() => ctx.drawImage(qr, 80, 80, 320, 320), 100);
      navigator.mediaDevices.getUserMedia = async () =>
        canvas.captureStream(10);
    });
    await click("Scan ID");
    await click("Scan Driver ID");
    await page.waitForFunction(
      () =>
        document.querySelector('input[aria-label="Driver ID"]')?.value ===
        "D17",
    );
    await click("Load driver");
    await click("Heavy");
    await see("36 Wh short");
    await click("Medium");
    await click("Hold pack B2");
    await see("Outgoing ID");
    await present(true);
    await page.reload();
    await see("Outgoing ID");
    await page.getByLabel("Outgoing ID", { exact: true }).fill("B2");
    await page.getByLabel("Returned ID", { exact: true }).fill("R3");
    await page.context().setOffline(true);
    await see("read only");
    assert.ok(
      await page.getByRole("button", { name: "Confirm exchange" }).isDisabled(),
    );
    await page.context().setOffline(false);
    await click("Confirm exchange");
    await see("Receipt S");
    assert.equal((await read()).receipts.length, 1);
    await reset("V2");
    await see("Hold pack L");
    await demo();
    await page.getByLabel("Specialist mix").selectOption("25");
    await click("Close");
    await see("Hold pack S");
    await click("Replay");
    await page.locator('[aria-label="First pack"]').waitFor();
    await click("Start guide");
    await guideNext();
    await click("Step");
    await see("Compare the remaining packs");
    await page.keyboard.press("Escape");
    await see("+5m");
    await size(390, 844, "replay");
    await click("Run 30 paired seeds");
    await see("wins");
    const download = page.waitForEvent("download");
    await click("Export JSON");
    assert.equal((await download).suggestedFilename(), "swapsense.json");
    await page
      .locator("select")
      .filter({ hasText: "Live decision" })
      .selectOption({ index: 1 });
    await see("paired futures");
    await click("Operations");
    await click("Start guide");
    await see("Trace the network");
    await page.keyboard.press("Escape");
    await page.locator(".sense-tour").waitFor({ state: "hidden" });
    await size(390, 844, "network");
    await click("Driver");
    await click("Start guide");
    await see("Meet the driver");
    await page.keyboard.press("Escape");
    await page.locator(".sense-tour").waitFor({ state: "hidden" });
    await reset("C150");
    await click("Reserve route");
    await see("12:10");
    await demo();
    await click("Disable B");
    await click("Close");
    await see("No confirmed route");
    await reset("W1");
    await see("Wait locally");
    await click("Join waitlist");
    await demo();
    await click("+7m");
    await click("Close");
    await see("Recommended pack");
    await click("Operator");
    await reset("D17");
    await see("Hold pack B2");
    await page.clock.install();
    await page.goto(url + "/tour?play");
    await page.getByRole("button", { name: "Pause", exact: true }).waitFor();
    for (let j = 1; j <= 12; j++) {
      await page.clock.fastForward(9100);
      await page
        .locator(".pt-copy .kicker")
        .filter({ hasText: j + 1 + " of 13" })
        .waitFor();
      await page.clock.fastForward(5600);
      if (j === 7) await see("Pack W ready");
      if (j === 9) await see("arrived at station");
      if (j === 10) await see("Choose S now");
    }
    await page.keyboard.press("Escape");
    assert.deepEqual(errors, []);
    console.log("Browser rehearsal passed");
  } finally {
    await browser.close();
  }
});
