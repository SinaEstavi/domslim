import { decode } from "./entities.js";
import type { Settings } from "./types.js";

export type Attributes = Record<string, string>;
export interface Start {
  kind: "start";
  tag: string;
  attrs: Attributes;
  raw?: string;
  incomplete: boolean;
  selfClosing?: boolean;
}
type Token = Start | { kind: "end"; tag: string } | { kind: "text"; text: string };
const raw = new Set(["script", "style", "xmp", "iframe", "noembed", "noframes", "title", "textarea"]);
const space = (c: string | undefined) => c === " " || c === "\n" || c === "\t" || c === "\r" || c === "\f";
const boundary = (c: string | undefined) => space(c) || c === ">" || c === "/";

function tagEnd(html: string, start: number): number {
  for (let i = start; i < html.length; i++) {
    const c = html[i]!;
    if (c === ">") return i;
    if (c === "'" || c === '"') {
      i = html.indexOf(c, i + 1);
      if (i < 0) break;
    }
  }
  return -1;
}

function rawEnd(html: string, start: number, tag: string): number {
  let state: "data" | "escaped" | "double" = "data";
  for (let i = start; i < html.length; i++) {
    if (state !== "data" && html[i] === ">" && html.startsWith("-->", i - 2)) {
      state = "data";
    }
    if (html[i] !== "<") continue;
    if (tag === "script" && state === "data" && html.startsWith("<!--", i)) {
      state = "escaped";
      continue;
    }
    const end = html[i + 1] === "/";
    if (!end && state !== "escaped") continue;
    const from = i + (end ? 2 : 1), after = from + tag.length;
    if (!boundary(html[after]) || html.slice(from, after).toLowerCase() !== tag) continue;
    // In double-escaped script data the first matching end tag only
    // returns to escaped data. It cannot close the element.
    if (!end) state = "double";
    else if (state === "double") state = "escaped";
    else return i;
  }
  return -1;
}

// Bounded lookahead (raw tag names <= 8), monotonic cursor, no whole-input lowercasing.
export function* tokens(html: string, cfg: Settings): Generator<Token> {
  const n = html.length;
  let i = 0, textStart = 0;
  while (i < n) {
    if (html[i] !== "<") { i++; continue; }
    // Preserve literal delimiter attempts as text, even if followed by a letter.
    if (html.startsWith("<<<", i)) {
      while (html[i + 1] === "<") i++;
      if (/^<(?:END_)?UNTRUSTED_WEB_CONTENT/i.test(html.slice(i, i + 32))) i++;
      continue;
    }
    const end = html[i + 1] === "/";
    const nameStart = i + (end ? 2 : 1);
    const declaration = html[i + 1] === "!" || html[i + 1] === "?";
    const letter = /[A-Za-z]/.test(html[nameStart] ?? "");
    if (!declaration && !end && !letter) { i++; continue; }
    if (i > textStart) yield { kind: "text", text: html.slice(textStart, i) };
    if (end && !letter) {
      // Bogus comments end at the first '>', even inside quotes.
      const close = html.indexOf(">", nameStart);
      if (close < 0) return;
      i = textStart = close + 1;
      continue;
    }
    if (declaration) {
      const comment = html.startsWith("<!--", i);
      const close = comment ? html.indexOf("-->", i + 4) : tagEnd(html, i + 2);
      if (close < 0) return;
      i = textStart = close + (comment ? 3 : 1);
      continue;
    }
    i = nameStart;
    while (i < n && !boundary(html[i])) i++;
    if (i === n) return;
    const tag = html.slice(nameStart, i).toLowerCase();
    if (end) {
      const close = tagEnd(html, i);
      if (close < 0) return;
      i = textStart = close + 1;
      yield { kind: "end", tag };
      continue;
    }
    const attrs: Attributes = Object.create(null);
    const token: Start = { kind: "start", tag, attrs, incomplete: false };
    let count = 0;
    while (i < n && html[i] !== ">") {
      if (space(html[i])) { i++; continue; }
      if (html[i] === "/") {
        if (html[i + 1] === ">") token.selfClosing = true;
        i++;
        continue;
      }
      const start = i++;
      while (i < n && !boundary(html[i]) && html[i] !== "=") i++;
      const key = html.slice(start, i).toLowerCase();
      while (space(html[i])) i++;
      let value = "";
      if (html[i] === "=") {
        i++;
        while (space(html[i])) i++;
        const quote = html[i];
        if (quote === "'" || quote === '"') {
          const finish = html.indexOf(quote, ++i);
          if (finish < 0) return;
          value = html.slice(i, finish);
          i = finish + 1;
        } else {
          const from = i;
          while (i < n && html[i] !== ">" && !space(html[i])) i++;
          value = html.slice(from, i);
        }
      }
      if (++count > cfg.maxAttrsPerElement) { token.incomplete = true; continue; }
      if (key in attrs) continue;
      if (value.length > cfg.maxAttrValueLen) {
        token.incomplete = true;
        continue;
      }
      attrs[key] = decode(value);
    }
    if (i === n) return;
    i++;
    if (raw.has(tag)) {
      const end = rawEnd(html, i, tag);
      if (end < 0) return;
      const close = tagEnd(html, end + 2 + tag.length);
      if (close < 0) return;
      if (tag === "script" || tag === "title") token.raw = html.slice(i, end);
      i = close + 1;
    }
    textStart = i;
    yield token;
  }
  if (i > textStart) yield { kind: "text", text: html.slice(textStart) };
}

export function decodeBytes(bytes: Uint8Array, cfg: Settings, warnings: string[]): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder().decode(bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  const head = Buffer.from(bytes.subarray(0, 1024)).toString("latin1");
  for (const token of tokens(head, cfg)) {
    if (token.kind !== "start" || token.tag !== "meta") continue;
    const a = token.attrs;
    const label = a.charset ?? (a["http-equiv"]?.trim().toLowerCase() === "content-type"
      ? /charset\s*=\s*["']?([^;\s"']+)/i.exec(a.content ?? "")?.[1] : undefined);
    if (!label) continue;
    const name = label.trim().toLowerCase();
    try {
      const decoder = new TextDecoder(name === "x-user-defined" ? "windows-1252" : name);
      if (decoder.encoding === "utf-16le" || decoder.encoding === "utf-16be") return new TextDecoder().decode(bytes);
      return decoder.decode(bytes);
    }
    catch { warnings.push("Unknown charset. Used UTF-8."); break; }
  }
  return new TextDecoder().decode(bytes);
}
