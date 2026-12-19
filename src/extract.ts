import { actionFor, fieldFor, fields } from "./actions.js";
import { metadata } from "./metadata.js";
import { attr, escapeMarkers, link } from "./text.js";
import { build, type Element } from "./tree.js";
import type { Context, Field, Form } from "./types.js";

const blocks = new Set(("address article aside blockquote br caption dd details div dl dt fieldset " +
  "figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section summary " +
  "table tr ul button select").split(" "));

export function extract(html: string, ctx: Context) {
  const tree = build(html, ctx);
  const { result, cfg } = ctx;
  const forms = new Map<Element, Form>();
  const assignments: [Element, Field][] = [];
  let parts: string[] = [], rtl = false, prefix = "";
  function flush() {
    if (parts.length) result.blocks.push((rtl ? "[dir=rtl] " : "") + prefix + escapeMarkers(parts.join(" ")));
    parts = [];
    prefix = "";
  }
  function add(text: string, direction: boolean) {
    if (!text) return;
    if (parts.length && rtl !== direction) flush();
    rtl = direction;
    parts.push(text);
  }

  function walk(el: Element, owner?: Element, selection?: Field) {
    const { a, tag } = el;
    if (tag === "svg" || tag === "math") return;
    metadata(el, ctx);
    if (["script", "title", "meta", "link", "base"].includes(tag)) return;
    const block = blocks.has(tag);
    if (block) flush();
    if (tag === "li") prefix = "- ";
    if (/^h[1-6]$/.test(tag)) prefix = "#".repeat(Number(tag[1])) + " ";
    if (tag === "form") {
      owner = el;
      if (result.forms.length < cfg.maxActions) {
        const form = { ref: "f" + (result.forms.length + 1), action: link(a.action, cfg.baseUrl) ?? "",
          method: attr(a.method).toLowerCase() || "get", fields: [] };
        forms.set(el, form);
        result.forms.push(form);
      } else ctx.warn("Form limit reached", true);
    }
    const action = actionFor(el, tree, ctx);
    if (action && fields.has(tag)) {
      const field = fieldFor(action);
      const form = a.form !== undefined ? tree.ids.get(a.form) : owner;
      if (form) assignments.push([form, field]);
      if (tag === "select") selection = field;
    }
    if (tag === "option" && selection?.options) {
      if (selection.options.length < 50) selection.options.push(attr(a.label) || el.label || attr(a.value));
      else ctx.warn("Option limit reached", true);
    }
    if (tag === "img") add(attr(a.alt), el.rtl);
    for (const child of el.children) {
      if (typeof child === "string") add(child, el.rtl);
      else walk(child, owner, selection);
    }
    if (block) flush();
  }
  walk(tree.root);
  flush();
  for (const [form, field] of assignments) forms.get(form)?.fields.push(field);
}
