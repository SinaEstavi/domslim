import type { Context } from "./types.js";
import type { Element } from "./tree.js";
import { attr, clean, link } from "./text.js";

const og = new Set(["title", "description", "type", "site_name", "url", "image", "locale"]);

// JSON.parse handles syntax. Bound nesting before serialization and clean both
// keys and values, including escaped Unicode that only becomes visible on parse.
function sanitizeJson(value: unknown, depth = 0): unknown {
  if (depth > 64) throw new RangeError();
  if (typeof value === "string") {
    const text = clean(value);
    if (/^(?:https?:|data:|javascript:|vbscript:|\/\/)/i.test(text.trimStart())) return link(text) ?? "";
    return text;
  }
  if (Array.isArray(value)) return value.map(v => sanitizeJson(v, depth + 1));
  if (value && typeof value === "object") {
    const out = Object.create(null);
    for (const [key, v] of Object.entries(value)) out[clean(key)] = sanitizeJson(v, depth + 1);
    return out;
  }
  return value;
}

export function metadata(node: Element, ctx: Context) {
  const { tag, a, raw } = node;
  const { cfg, result: { meta } } = ctx;
  if (tag === "html" || tag === "body") {
    if (a.lang) meta.lang ??= attr(a.lang);
    if (a.dir) meta.dir ??= attr(a.dir);
  } else if (tag === "title" && node.label) meta.title ??= node.label;
  else if (tag === "link" && a.rel?.toLowerCase().split(/\s+/).includes("canonical")) {
    const url = link(a.href, cfg.baseUrl);
    if (url) meta.canonical ??= url;
  } else if (tag === "meta") {
    const prop = a.property?.trim().toLowerCase();
    const key = prop?.slice(3);
    if (prop?.startsWith("og:") && key && og.has(key) && a.content) {
      const value = key === "url" || key === "image" ? link(a.content, cfg.baseUrl) : attr(a.content);
      if (value) meta.og[key] ??= value;
    }
  } else if (tag === "script" && raw !== undefined &&
      a.type?.split(";", 1)[0]?.trim().toLowerCase() === "application/ld+json") {
    if (meta.jsonLd.length >= 32 || Buffer.byteLength(raw) > cfg.maxJsonLdBytes) {
      ctx.warn("JSON-LD limit reached", true);
      return;
    }
    try { meta.jsonLd.push(sanitizeJson(JSON.parse(raw))); }
    catch { ctx.warn("Invalid or deeply nested JSON-LD skipped"); }
  }
}
