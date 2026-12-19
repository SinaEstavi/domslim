import type { Context } from "./types.js";
import { tokens, type Attributes, type Start } from "./tokenizer.js";
import { attr, cap, compact, content, escapeMarkers } from "./text.js";

export interface Element {
  tag: string;
  a: Attributes;
  parent?: Element;
  children: (string | Element)[];
  ordinal: number;
  raw?: string;
  label: string;
  rtl: boolean;
}
interface Frame {
  tag: string;
  scope: number;
  previous: number;
  node?: Element;
  counts?: Map<string, number>;
  summarySeen?: boolean;
}
export interface Tree {
  root: Element;
  ids: Map<string, Element | null>;
  names: Set<string>;
  labels: Map<string, Element[]>;
}

const closed = new Set(("area base br col embed hr img input link meta source track wbr " +
  "script style xmp iframe noembed noframes title textarea").split(" "));
const ignored = new Set(["style", "xmp", "iframe", "noembed", "noframes"]);
const scopes = new Set(["template", "noscript", "svg", "math", "datalist"]);
const closesP = new Set(("p address article aside blockquote details div dl fieldset figure footer form " +
  "h1 h2 h3 h4 h5 h6 header hr main menu nav ol pre section table ul li dt dd").split(" "));
const implied = new Map<string, [string[], string[]]>([
  ["li", [["li"], ["ul", "ol", "menu"]]],
  ["dt", [["dt", "dd"], ["dl"]]], ["dd", [["dt", "dd"], ["dl"]]],
  ["option", [["option"], ["select", "datalist"]]],
  ["tr", [["tr"], ["table"]]],
  ["td", [["th", "td"], ["tr", "table"]]], ["th", [["th", "td"], ["tr", "table"]]]
]);
function suppressed(t: Start, parent: Frame, ctx: Context): boolean {
  const { attrs: a, tag } = t;
  if (!parent.node || t.incomplete || ignored.has(tag)) return true;
  if (tag === "template") {
    const mode = a.shadowrootmode?.trim().toLowerCase();
    if (mode !== "open" && mode !== "closed") return true;
  }
  if (tag === "datalist" || (tag === "dialog" && !("open" in a))) return true;
  if (tag === "noscript" && !ctx.cfg.keepNoscript) return true;
  if (parent.tag === "details" && !("open" in parent.node.a)) {
    if (tag !== "summary" || parent.summarySeen) return true;
    parent.summarySeen = true;
  }
  if (("hidden" in a && a.hidden?.trim().toLowerCase() !== "until-found") ||
      a["aria-hidden"]?.trim().toLowerCase() === "true" || "inert" in a) return true;
  const style = a.style;
  return !!style && (/(?:^|;)\s*display\s*:\s*none\b/i.test(style)
    || /(?:^|;)\s*visibility\s*:\s*(?:hidden|collapse)\b/i.test(style)
    || /(?:^|;)\s*opacity\s*:\s*(?:0|0\.0+)(?:\s|!|;|$)/i.test(style)
    || /(?:^|;)\s*font-size\s*:\s*0[a-z%]*(?:\s|!|;|$)/i.test(style));
}

export function build(html: string, ctx: Context): Tree {
  const root: Element = { tag: "", a: {}, children: [], ordinal: 1, label: "", rtl: false };
  const stack: Frame[] = [{ tag: "", node: root, scope: 0, previous: 0 }];
  // Nearest open index per tag. Reject missing and out-of-scope closes
  // before scanning, restoring the previous same-tag index on each pop.
  const open = new Map<string, number>();
  function popTo(targets: string[], until: string[] = []) {
    let target = 0;
    for (const tag of targets) target = Math.max(target, open.get(tag) ?? 0);
    if (!target || target < stack.at(-1)!.scope) return;
    // Only implied closes need additional ancestor checks.
    if (until.length) {
      for (let i = stack.length - 1; i > target; i--) {
        const { tag, node } = stack[i]!;
        if (until.includes(tag) || (!node && stack[i - 1]!.node)) return;
      }
    }
    while (stack.length > target) {
      const frame = stack.pop()!;
      if (frame.previous) open.set(frame.tag, frame.previous);
      else open.delete(frame.tag);
    }
  }
  const ids = new Map<string, Element | null>();
  const names = new Set<string>(), duplicates = new Set<string>();
  const labels = new Map<string, Element[]>();
  const stats = ctx.result.stats;
  // Beyond the depth limit visible children attach to the last retained parent.
  // Suppressed overflow uses a constant-space barrier, never a recursive skip.
  let barrier = "", nesting = 0;
  for (const t of tokens(html, ctx.cfg)) {
    if (t.kind !== "end") {
      if (stats.nodesVisited >= ctx.cfg.maxNodes) { ctx.warn("Node limit reached", true); break; }
      stats.nodesVisited++;
    }
    if (barrier) {
      if (t.kind !== "text" && t.tag === barrier) {
        nesting += t.kind === "end" ? -1 : 1;
        if (!nesting) barrier = "";
      }
      continue;
    }
    if (t.kind === "end") { popTo([t.tag]); continue; }
    if (t.kind === "text") {
      const parent = stack.at(-1)!.node;
      if (parent && !(parent.tag === "details" && !("open" in parent.a))) {
        const value = content(t.text);
        if (value) parent.children.push(value);
      }
      continue;
    }
    const { tag, attrs: a } = t;
    if (t.incomplete) ctx.warn("Attribute limit reached. Element omitted.", true);
    if (closesP.has(tag)) popTo(["p"], ["table", "template"]);
    const rule = implied.get(tag);
    if (rule) popTo(...rule);
    const parent = stack.at(-1)!;
    const scope = scopes.has(tag) || (tag === "dialog" && !("open" in a)) ? stack.length : parent.scope;
    const frame: Frame = { tag, scope, previous: open.get(tag) ?? 0 };
    if (parent.node) {
      const counts = parent.counts ??= new Map();
      const ordinal = (counts.get(tag) ?? 0) + 1;
      counts.set(tag, ordinal);
      if (!suppressed(t, parent, ctx)) {
        const rtl = a.dir ? a.dir.trim().toLowerCase() === "rtl" : parent.node.rtl;
        const node: Element = { tag, a, ordinal, rtl, parent: parent.node, children: [], label: "" };
        if (t.raw !== undefined) node.raw = t.raw;
        if (tag === "title" && t.raw) node.children.push(content(t.raw));
        frame.node = node;
        parent.node.children.push(node);
        if (tag === "label" && a.for) {
          const list = labels.get(a.for) ?? [];
          list.push(node);
          labels.set(a.for, list);
        }
      } else if (!ignored.has(tag)) stats.hiddenNodesDropped++;
    }
    if (a.id) ids.set(a.id, ids.has(a.id) ? null : frame.node ?? null);
    if (a.name) {
      if (names.has(a.name)) duplicates.add(a.name);
      names.add(a.name);
    }
    const foreign = tag === "svg" || tag === "math" || open.has("svg") || open.has("math");
    if (!closed.has(tag) && !(foreign && t.selfClosing)) {
      if (stack.length <= 256) {
        stack.push(frame);
        open.set(tag, stack.length - 1);
      } else {
        ctx.warn("Depth limit reached. Flattened descendants.", true);
        if (!frame.node || tag === "svg" || tag === "math" || tag === "details") {
          barrier = tag;
          nesting = 1;
        }
      }
    }
  }
  for (const key of duplicates) names.delete(key);
  summarize(root);
  return { root, ids, names, labels };
}

// Compute bounded subtree labels once. Repeated references never rescan the tree.
function summarize(node: Element, graphic = false): void {
  const { tag, a } = node;
  const inside = graphic || tag === "svg" || tag === "math";
  let label = tag === "img" ? attr(a.alt) : "";
  for (const child of node.children) {
    let text: string;
    if (typeof child === "string") {
      text = !inside || tag === "title" || tag === "desc" ? child : "";
    } else {
      summarize(child, inside && tag !== "desc");
      text = child.label;
    }
    if (text && label.length < 400) label += " " + cap(text);
  }
  node.label = inside && attr(a["aria-label"]) || cap(escapeMarkers(compact(label)));
}
