"use strict";
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const client = require("..");

// 1x1 transparent PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bgclient-"));
const photo = path.join(dir, "photo.jpg");
fs.writeFileSync(photo, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]));

let server, base, seen, answer;
before(() => new Promise((ready) => {
  server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const url = new URL(req.url, "http://localhost");
    seen = { method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, fields: {} };
    if (chunks.length) {
      const form = await new Response(Buffer.concat(chunks), { headers: { "content-type": req.headers["content-type"] } }).formData();
      for (const [key, value] of form) {
        seen.fields[key] = typeof value === "string" ? value : { name: value.name, bytes: Buffer.from(await value.arrayBuffer()) };
      }
    }
    res.writeHead(answer.status || 200, answer.headers || {});
    res.end(answer.body || PNG);
  }).listen(0, "127.0.0.1", () => { base = `http://127.0.0.1:${server.address().port}`; ready(); });
}));
after(() => { server.close(); fs.rmSync(dir, { recursive: true }); });
beforeEach(() => {
  seen = null; answer = {};
  delete process.env.BACKGROUND_REMOVAL_SERVICE;
  delete process.env.BACKGROUND_REMOVAL_ENDPOINT;
});

test("file: sends what the old package sent, and reads the same result fields", async () => {
  answer = { headers: { "x-credits-charged": "0.25", "x-type": "animal", "x-width": "566", "x-height": "440", "x-ratelimit-limit": "34", "x-ratelimit-remaining": "33", "x-ratelimit-reset": "1798644565" } };
  const outputFile = path.join(dir, "out.png");
  const result = await client.removeBackgroundFromImageFile({ path: photo, apiKey: "k1", endpoint: `${base}/v1.0/removebg`, crop: true, crop_margin: "30px", scale: "80%", bg_color: "81d4fa", outputFile });
  assert.equal(seen.method, "POST");
  assert.equal(seen.path, "/v1.0/removebg");
  assert.equal(seen.headers["x-api-key"], "k1");
  assert.equal(seen.fields.image_file.name, "photo.jpg");
  assert.deepEqual(seen.fields.image_file.bytes, fs.readFileSync(photo));
  delete seen.fields.image_file;
  assert.deepEqual(seen.fields, { size: "preview", type: "auto", crop: "true", crop_margin: "30px", scale: "80%", bg_color: "81d4fa" });
  assert.deepEqual(fs.readFileSync(outputFile), PNG);
  assert.deepEqual(result, {
    base64img: PNG.toString("base64"), creditsCharged: "0.25", detectedType: "animal", resultWidth: "566", resultHeight: "440",
    rateLimit: "34", rateLimitRemaining: "33", rateLimitReset: "1798644565", retryAfter: undefined,
  });
});

test("url and base64", async () => {
  await client.removeBackgroundFromImageUrl({ url: "https://example.com/a.jpg", apiKey: "k", endpoint: base });
  assert.equal(seen.fields.image_url, "https://example.com/a.jpg");
  for (const prefix of ["", "data:image/jpeg;base64,"]) {
    await client.removeBackgroundFromImageBase64({ base64img: prefix + fs.readFileSync(photo, "base64"), apiKey: "k", endpoint: base });
    assert.deepEqual(seen.fields.image_file.bytes, fs.readFileSync(photo));
  }
});

test("the service can come from the environment, and an endpoint can replace its address", async () => {
  process.env.BACKGROUND_REMOVAL_SERVICE = "cutmatte";
  process.env.BACKGROUND_REMOVAL_ENDPOINT = `${base}/v1.0/removebg`;
  await client.removeBackgroundFromImageFile({ path: photo, apiKey: "k" });
  assert.equal(seen.path, "/v1.0/removebg");
});

test("no service, or a misspelled one, is refused before anything is sent", async () => {
  await assert.rejects(client.removeBackgroundFromImageFile({ path: photo, apiKey: "k" }), (e) => e[0].code === "no_service");
  await assert.rejects(client.removeBackgroundFromImageFile({ path: photo, apiKey: "k", service: "toString" }), (e) => e[0].code === "no_service");
});

test("options a service would ignore are refused instead", async () => {
  const refused = (options, words) => assert.rejects(
    client.removeBackgroundFromImageFile({ path: photo, apiKey: "k", endpoint: base, ...options }),
    (e) => e[0].code === "unsupported_option" && words.every((w) => e[0].title.includes(w)));
  await refused({ service: "shortpixel", crop: true, scale: "50%" }, ["crop", "scale"]);
  await refused({ service: "photoroom", bg_image_url: "https://example.com/b.jpg" }, ["bg_image_url"]);
  await refused({ service: "rembg", format: "jpg" }, ["format=jpg"]);
  assert.equal(seen, null);
  await client.removeBackgroundFromImageFile({ path: photo, apiKey: "k", endpoint: base, service: "shortpixel", crop: false, scale: "original", add_shadow: false });
  assert.deepEqual(Object.keys(seen.fields).sort(), ["image_file", "size", "type"]);
});

test("photoroom: old size names are translated and pictures are uploaded", async () => {
  await client.removeBackgroundFromImageFile({ path: photo, apiKey: "k", endpoint: base, service: "photoroom", size: "4k", crop: true, format: "auto", bg_color: "81d4fa" });
  delete seen.fields.image_file;
  assert.deepEqual(seen.fields, { size: "full", crop: "true", bg_color: "#81d4fa" });
  await assert.rejects(client.removeBackgroundFromImageUrl({ url: "https://example.com/a.jpg", apiKey: "k", endpoint: base, service: "photoroom" }), (e) => /url/.test(e[0].title));
});

test("rembg: upload, address, background color and mask", async () => {
  const result = await client.removeBackgroundFromImageFile({ path: photo, endpoint: `${base}/api/remove`, service: "rembg", bg_color: "#fff" });
  assert.deepEqual(seen.fields.file.bytes, fs.readFileSync(photo));
  delete seen.fields.file;
  assert.deepEqual(seen.fields, { model: "isnet-general-use", bgc: "255,255,255" });
  assert.equal(seen.headers["x-api-key"], undefined);
  assert.equal(result.resultWidth, "1");
  await client.removeBackgroundFromImageUrl({ url: "https://example.com/a.jpg?x=1&y=2", endpoint: `${base}/api/remove`, service: "rembg", channels: "alpha" });
  assert.equal(seen.method, "GET");
  assert.deepEqual(seen.query, { url: "https://example.com/a.jpg?x=1&y=2", model: "isnet-general-use", om: "true" });
});

test("every service's errors arrive as [{ title, code }]", async () => {
  const error = async (status, body) => {
    answer = { status, body: typeof body === "string" ? body : JSON.stringify(body) };
    try { await client.removeBackgroundFromImageFile({ path: photo, apiKey: "k", endpoint: base }); } catch (e) { return e; }
    assert.fail("resolved");
  };
  assert.deepEqual(await error(403, { errors: [{ title: "API Key invalid", code: "auth_failed" }] }), [{ title: "API Key invalid", code: "auth_failed" }]);
  assert.deepEqual(await error(400, { detail: "Please provide an image.", status_code: 400, type: "missing_image" }), [{ title: "Please provide an image.", code: "missing_image" }]);
  assert.deepEqual(await error(401, { error: { message: "No." } }), [{ title: "No.", code: "http_401" }]);
  assert.deepEqual(await error(502, "<html>Bad gateway</html>"), [{ title: "custom answered with status 502", code: "http_502" }]);
});

test("a missing file and an unreachable service reject too", async () => {
  await assert.rejects(client.removeBackgroundFromImageFile({ path: path.join(dir, "none.jpg"), apiKey: "k", endpoint: base }), (e) => e[0].code === "file_not_read");
  await assert.rejects(client.removeBackgroundFromImageFile({ path: photo, apiKey: "k", endpoint: "http://127.0.0.1:9/x" }), (e) => e[0].code === "request_failed");
});
