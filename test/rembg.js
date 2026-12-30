"use strict";
// Against a rembg server on this machine: node test/rembg.js photo.jpg
const assert = require("node:assert/strict");
const client = require("..");

const path = process.argv[2];
const url = "https://raw.githubusercontent.com/danielgatis/rembg/main/examples/animal-1.jpg";

(async () => {
  const seen = new Set();
  for (const [what, call] of [
    ["file", () => client.removeBackgroundFromImageFile({ path })],
    ["color", () => client.removeBackgroundFromImageFile({ path, bg_color: "81d4fa" })],
    ["mask", () => client.removeBackgroundFromImageFile({ path, channels: "alpha" })],
    ["url", () => client.removeBackgroundFromImageUrl({ url })],
  ]) {
    const started = Date.now();
    const result = await call();
    console.log(what, `${result.resultWidth}x${result.resultHeight}`, `${result.base64img.length} characters`, `${Date.now() - started} ms`);
    assert.ok(Number(result.resultWidth) > 100, what);
    seen.add(result.base64img.length);
  }
  assert.ok(seen.size >= 3, "color, mask and cutout should differ");
})().catch((error) => { console.error(error); process.exit(1); });
