import { randomBytes } from "node:crypto";
import { measure } from "./text.js";
import type { Action, Form, Metadata, Options, Settings, SlimResult } from "./types.js";
import { DomslimError } from "./types.js";

export type FormatOptions = Pick<Options, "envelope" | "envelopeId" | "metadata">;
const quote = (s: string) => JSON.stringify(s);
// Reserve bare bracketed references for action/form rows in both text formats.
function blockLine(block: string) {
  const rtl = block.startsWith("[dir=rtl] ") ? "[dir=rtl] " : "";
  return rtl + block.slice(rtl.length).replace(/^(- |#{1,6} )?\[/gm, "$1\\[");
}
function actionLine(a: Action) {
  const parts = ["[" + a.ref + "]", a.tag === "input" ? a.type! : a.role, quote(a.name)];
  if (a.href !== undefined) parts.push(quote(a.href));
  if (a.fieldName) parts.push("name=" + quote(a.fieldName));
  if (a.value !== undefined) parts.push("value=" + quote(a.value));
  if (a.required) parts.push("required");
  if (a.disabled) parts.push("disabled");
  if (a.checked !== undefined) parts.push(a.checked ? "checked" : "unchecked");
  return parts.join(" ");
}
function formLine(form: Form) {
  return "[" + form.ref + "] " + form.method + " " + quote(form.action)
    + form.fields.map(f => " " + f.ref).join("");
}
function delimiters(id: string) {
  if (!/^[a-f0-9]{16}$/.test(id)) throw new DomslimError("E_OPTIONS", "Invalid envelopeId");
  return ["<<<UNTRUSTED_WEB_CONTENT id=" + id + ">>>",
    "<<<END_UNTRUSTED_WEB_CONTENT id=" + id + ">>>"] as const;
}
function hasMetadata(meta: Metadata) {
  return meta.title || meta.lang || meta.dir || meta.canonical || meta.jsonLd.length || Object.keys(meta.og).length;
}
function lines(r: SlimResult, md: boolean, metadata: boolean) {
  const rows: string[] = [];
  if (metadata && hasMetadata(r.meta)) rows.push("Metadata " + JSON.stringify(r.meta));
  for (const block of r.blocks) rows.push(blockLine(block));
  for (const a of r.actions) rows.push((md ? "- " : "") + actionLine(a));
  for (const f of r.forms) rows.push((md ? "- " : "") + formLine(f));
  return rows;
}
export function formatAgent(result: SlimResult, opts: FormatOptions = {}): string {
  const body = lines(result, false, !!opts.metadata);
  if (opts.envelope === false) return body.join("\n");
  const [start, end] = delimiters(opts.envelopeId ?? randomBytes(8).toString("hex"));
  return [start, ...body, end].join("\n");
}
export function formatMarkdown(result: SlimResult, opts: Pick<FormatOptions, "metadata"> = {}): string {
  return lines(result, true, !!opts.metadata).join("\n\n");
}

// Measure compact JSON including the stats themselves. Only the ASCII stats
// suffix changes. Rare digit-length oscillations use legal trailing whitespace.
function sizeJson(r: SlimResult) {
  const stats = r.stats;
  const json = JSON.stringify(r);
  const bodyBytes = Buffer.byteLength(json) - JSON.stringify(stats).length;
  const { chars, units } = measure(json);
  let bytes = Buffer.byteLength(json);
  const initial = bytes;
  for (let step = 0; ; step++) {
    stats.outputBytes = bytes;
    stats.outputChars = chars + bytes - initial;
    stats.estimatedOutputTokens = Math.ceil((units + 3 * (bytes - initial)) / 12);
    stats.estimatedReduction = stats.inputBytes === 0 ? 0 : 1 - bytes / stats.inputBytes;
    const next = bodyBytes + JSON.stringify(stats).length;
    if (next === bytes || (step >= 8 && next < bytes)) return;
    bytes = next;
  }
}

export function render(r: SlimResult, opts: Options = {}): string {
  if (opts.format === "json") {
    const text = JSON.stringify(r);
    return text + " ".repeat(Math.max(0, r.stats.outputBytes - Buffer.byteLength(text)));
  }
  return opts.format === "md" ? formatMarkdown(r, opts) : formatAgent(r, opts);
}

function budget(r: SlimResult, cfg: Settings, limit: number) {
  const json = cfg.format === "json", md = cfg.format === "md";
  const sep = md ? 6 : 3;
  let remaining = limit * 12;
  let started = false, full = false;
  function fits(text: string, chargeSeparator = started): boolean {
    if (full) return false;
    const cost = measure(text).units + (chargeSeparator ? sep : 0);
    if (cost > remaining) {
      full = r.truncated = true;
      return false;
    }
    remaining -= cost;
    started = true;
    return true;
  }
  const empty: Metadata = { og: {}, jsonLd: [] };
  if (json) {
    // Reserve mandatory schema, diagnostics and metrics even for a tiny budget.
    const shell = { ...r, meta: empty, blocks: [], actions: [], forms: [], truncated: true };
    remaining -= measure(JSON.stringify(shell)).units + 3 * 24;
    remaining += measure(JSON.stringify(empty)).units;
    if (!fits(JSON.stringify(r.meta), false)) r.meta = empty;
  } else {
    if (!md && cfg.envelope) fits(delimiters("0000000000000000").join("\n"));
    if (cfg.metadata && hasMetadata(r.meta) && !fits("Metadata " + JSON.stringify(r.meta))) r.meta = empty;
  }
  function prefix<T>(items: T[], line: (item: T) => string): T[] {
    let n = 0;
    for (const item of items) {
      if (full || !fits(json ? JSON.stringify(item) : line(item), json ? n > 0 : started)) break;
      n++;
    }
    return items.slice(0, n);
  }
  r.blocks = prefix(r.blocks, blockLine);
  r.actions = prefix(r.actions, a => (md ? "- " : "") + actionLine(a));
  r.forms = prefix(r.forms, f => (md ? "- " : "") + formLine(f));
}

export function finalize(r: SlimResult, cfg: Settings) {
  if (cfg.format === "json") {
    sizeJson(r);
    if (cfg.maxTokens === undefined || r.stats.estimatedOutputTokens <= cfg.maxTokens) return;
  }
  if (cfg.maxTokens !== undefined) budget(r, cfg, cfg.maxTokens);
  if (cfg.format === "json") return sizeJson(r);
  const text = render(r, { ...cfg, envelopeId: "0000000000000000" });
  const { chars, tokens } = measure(text);
  const s = r.stats;
  s.outputChars = chars;
  s.outputBytes = Buffer.byteLength(text);
  s.estimatedOutputTokens = tokens;
  s.estimatedReduction = s.inputBytes === 0 ? 0 : 1 - s.outputBytes / s.inputBytes;
}
