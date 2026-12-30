"use strict";
const fs = require("fs");
const path = require("path");

const HELP = "https://flintglade.com/background-removal/";
const SHADOWS = ["add_shadow", "shadow_type", "shadow_opacity"];

// `lacks` holds what a service would drop without saying so, or cannot do at all.
const SERVICES = {
  api4ai: { url: "https://api4ai.cloud/img-bg-removal/v1/rbg/v1.0/removebg" },
  cutmatte: { url: "https://api.cutmatte.com/v1.0/removebg" },
  photoroom: {
    url: "https://sdk.photoroom.com/v1/segment",
    lacks: ["url", "bg_image_url", "roi", "scale", "position", "crop_margin", ...SHADOWS],
    formats: ["png", "jpg", "webp"],
  },
  shortpixel: {
    url: "https://remove-bg-di.shortpixel.com/v1.0/removebg",
    lacks: ["roi", "scale", "position", "crop", "crop_margin", ...SHADOWS],
  },
  removebg: { url: "https://api.remove.bg/v1.0/removebg" },
  rembg: {
    url: "http://127.0.0.1:7000/api/remove",
    lacks: ["bg_image_url", "roi", "scale", "position", "crop", "crop_margin", ...SHADOWS],
    formats: ["png"],
  },
};

const FIELDS = ["size", "type", "format", "scale", "position", "crop", "crop_margin", "roi",
  "bg_color", "bg_image_url", "channels", ...SHADOWS];
const DEFAULTS = { scale: "original", position: "original", roi: "0% 0% 100% 100%", shadow_type: "none" };

const HEX = /^([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

const fail = (code, title, detail) => [{ title, code, detail }];

function pickService(options) {
  const url = options.endpoint || process.env.BACKGROUND_REMOVAL_ENDPOINT;
  const name = String(options.service || process.env.BACKGROUND_REMOVAL_SERVICE || "").toLowerCase();
  if (!name && url) return { name: "custom", url };
  if (!Object.prototype.hasOwnProperty.call(SERVICES, name)) {
    throw fail("no_service", name ? `Unknown background removal service "${name}"` : "No background removal service chosen",
      `Set BACKGROUND_REMOVAL_SERVICE, or pass "service", to one of: ${Object.keys(SERVICES).join(", ")}. ` +
      `What each one costs and where to get a key: ${HELP}`);
  }
  return { name, ...SERVICES[name], ...(url && { url }) };
}

function given(options) {
  const out = {};
  for (const key of FIELDS) {
    const value = options[key];
    if (value === undefined || value === null || value === "" || value === false) continue;
    if (value === DEFAULTS[key]) continue;
    out[key] = String(value);
  }
  return out;
}

function hexToRgba(color) {
  let hex = color.replace(/^#/, "");
  if (!HEX.test(hex)) {
    throw fail("invalid_bg_color", "rembg needs bg_color as a hex code", `Got "${color}". Use for example 81d4fa.`);
  }
  if (hex.length < 6) hex = hex.replace(/./g, "$&$&");
  return hex.match(/../g).map((pair) => parseInt(pair, 16)).join(",");
}

function translate(service, fields) {
  if (service.name === "photoroom") {
    delete fields.type;
    fields.size = { small: "preview", regular: "preview", "4k": "full", auto: "full" }[fields.size] || fields.size;
    if (fields.format === "auto") delete fields.format;
    if (HEX.test(fields.bg_color)) fields.bg_color = `#${fields.bg_color}`;
  }
  if (service.name === "rembg") {
    const out = { model: process.env.REMBG_MODEL || "isnet-general-use" };
    if (fields.channels === "alpha") out.om = "true";
    if (fields.bg_color) out.bgc = hexToRgba(fields.bg_color);
    return out;
  }
  return fields;
}

async function removeBackground(options, source) {
  const service = pickService(options);
  const fields = { size: "preview", type: "auto", ...given(options) };

  const missing = (service.lacks || []).filter((key) => key in fields || key in source);
  if (service.formats && fields.format && fields.format !== "auto" && !service.formats.includes(fields.format)) {
    missing.push(`format=${fields.format}`);
  }
  if (missing.length) {
    throw fail("unsupported_option", `${service.name} does not support: ${missing.join(", ")}`,
      `Leave it out or choose a service that has it. What each one can do: ${HELP}`);
  }

  const rembg = service.name === "rembg";
  const params = translate(service, fields);
  const headers = {};
  if (options.apiKey) headers["X-Api-Key"] = options.apiKey;

  let response;
  if (rembg && source.url) {
    const url = new URL(service.url);
    for (const [key, value] of Object.entries({ url: source.url, ...params })) url.searchParams.set(key, value);
    response = await send(url, { headers });
  } else {
    const body = new FormData();
    if (source.url) body.append("image_url", source.url);
    else body.append(rembg ? "file" : "image_file", new Blob([source.image]), source.name);
    for (const [key, value] of Object.entries(params)) body.append(key, value);
    response = await send(service.url, { method: "POST", headers, body });
  }

  const image = Buffer.from(await response.arrayBuffer());
  if (response.status !== 200) throw readErrors(service, response.status, image.toString("utf8"));
  if (options.outputFile) await fs.promises.writeFile(options.outputFile, image);

  const header = (key) => response.headers.get(key) || undefined;
  const png = image.length > 24 && image.toString("latin1", 1, 4) === "PNG";
  return {
    base64img: image.toString("base64"),
    creditsCharged: header("x-credits-charged"),
    detectedType: header("x-type"),
    resultWidth: header("x-width") || (png ? String(image.readUInt32BE(16)) : undefined),
    resultHeight: header("x-height") || (png ? String(image.readUInt32BE(20)) : undefined),
    rateLimit: header("x-ratelimit-limit"),
    rateLimitRemaining: header("x-ratelimit-remaining"),
    rateLimitReset: header("x-ratelimit-reset"),
    retryAfter: header("retry-after"),
  };
}

async function send(url, init) {
  try {
    return await fetch(url, init);
  } catch (error) {
    throw fail("request_failed", `Could not reach ${new URL(url).host}`, (error.cause && error.cause.message) || error.message);
  }
}

// Every service words its errors differently; callers of the old package expect [{ title, code }].
function readErrors(service, status, text) {
  let body;
  try { body = JSON.parse(text); } catch (_) { body = {}; }
  if (Array.isArray(body.errors) && body.errors.length) return body.errors;
  const detail = body.detail || (body.error && body.error.message) || body.message;
  const title = typeof detail === "string" ? detail : detail ? JSON.stringify(detail) : `${service.name} answered with status ${status}`;
  return [{ title, code: body.type || `http_${status}` }];
}

async function removeBackgroundFromImageFile(options) {
  let image;
  try {
    image = await fs.promises.readFile(options.path);
  } catch (error) {
    throw fail("file_not_read", `Could not read ${options.path}`, error.message);
  }
  return removeBackground(options, { image, name: path.basename(options.path) });
}

async function removeBackgroundFromImageUrl(options) {
  return removeBackground(options, { url: String(options.url) });
}

async function removeBackgroundFromImageBase64(options) {
  const image = Buffer.from(String(options.base64img).replace(/^data:[^,]*,/, ""), "base64");
  return removeBackground(options, { image, name: "image" });
}

exports.removeBackgroundFromImageFile = removeBackgroundFromImageFile;
exports.removeBackgroundFromImageUrl = removeBackgroundFromImageUrl;
exports.removeBackgroundFromImageBase64 = removeBackgroundFromImageBase64;
