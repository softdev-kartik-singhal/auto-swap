import { build } from "esbuild";
import qr from "qrcode";
import { writeFileSync } from "node:fs";
await build({
  entryPoints: ["app.jsx"],
  bundle: true,
  minify: true,
  outfile: "dist/app.js",
  define: { "process.env.NODE_ENV": '"production"' },
});
await qr.toFile("dist/qr.svg", "D17", { width: 320 });
writeFileSync(
  "dist/index.html",
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SwapSense · Gwalior</title><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script></html>',
);
