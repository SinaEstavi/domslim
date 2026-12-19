import { decode } from "./entities.js";

// Consume CSI and string controls without backtracking on unterminated input.
function stripAnsi(text: string): string {
  if (!/[\x1b\x90\x98\x9b\x9d-\x9f]/.test(text)) return text;
  const parts: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length;) {
    const ch = text[i++]!;
    if (!/[\x1b\x90\x98\x9b\x9d-\x9f]/.test(ch)) continue;
    if (i - 1 > start) parts.push(text.slice(start, i - 1));
    const kind = ch === "\x1b" ? text[i++] : ch;
    if (kind === "[" || kind === "\x9b") {
      while (i < text.length && /[ -?]/.test(text[i]!)) i++;
      if (i < text.length && /[@-~]/.test(text[i]!)) i++;
    } else if (kind && /[\]PX^_\x90\x98\x9d-\x9f]/.test(kind)) {
      while (i < text.length) {
        const c = text[i++];
        if (c === "\x07" || c === "\x9c") break;
        if (c === "\x1b" && text[i] === "\\") { i++; break; }
      }
    }
    start = i;
  }
  return parts.join("") + text.slice(start);
}

export function escapeMarkers(text: string): string {
  return text.replace(/<<</g, "‹‹‹").replace(/>>>/g, "›››");
}
export function clean(text: string): string {
  const visible = text.replace(/[\u00ad\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\ufff9-\ufffb\u{e0000}-\u{e007f}\u{e0100}-\u{e01ef}]+/gu, "")
    .replace(/[\u2028\u2029]/g, " ");
  return escapeMarkers(stripAnsi(visible).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]+/g, "").toWellFormed());
}
export function compact(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}
export function cap(text: string, n = 200): string {
  if (text.length <= n) return text;
  return Array.from(text.slice(0, n * 2)).slice(0, n).join("");
}
export function attr(text = ""): string {
  return cap(compact(clean(text)));
}
export function content(text: string): string {
  return compact(clean(decode(text.replace(/\r\n?/g, "\n"))));
}

export function link(raw: string | undefined, base?: string): string | undefined {
  if (raw === undefined) return;
  const value = clean(raw).replace(/[\t\n]/g, "").trim();
  const scheme = value.slice(0, Math.max(0, value.indexOf(":"))).replace(/\s/g, "").toLowerCase();
  if (scheme === "javascript" || scheme === "vbscript") return;
  if (scheme === "data") {
    const mime = value.slice(value.indexOf(":") + 1).split(/[;,]/, 1)[0]!;
    return cap("data:" + (/^[\w.+-]+\/[\w.+-]+$/.test(mime) ? mime : ""), 64);
  }
  const absolute = /^[A-Za-z][\w+.-]*:/.test(value);
  const network = /^[\\/]{2}/.test(value);
  if (!absolute && !network && !base) return cap(value, 300);
  try {
    const url = new URL(value, base ?? (network ? "https://local.invalid" : undefined));
    url.username = "";
    url.password = "";
    const href = network && !base ? url.href.slice(url.protocol.length) : url.href;
    return cap(clean(href), 300);
  } catch { return; }
}

// Twelfths of a token. Round only once, including mixed-script documents.
export function measure(text: string) {
  let chars = 0, units = 0;
  for (let i = 0; i < text.length; i++, chars++) {
    const cp = text.codePointAt(i)!;
    if (cp > 0xffff) i++;
    units += cp < 128 || /\p{Script=Latin}/u.test(String.fromCodePoint(cp)) ? 3 : 8;
  }
  return { chars, units, tokens: Math.ceil(units / 12) };
}
