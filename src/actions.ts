import type { Action, Context, Field } from "./types.js";
import type { Element, Tree } from "./tree.js";
import { attr, cap, clean, compact, link } from "./text.js";

const roles = new Set("button link checkbox tab menuitem switch option combobox textbox".split(" "));
export const fields = new Set(["input", "textarea", "select", "button"]);
function roleOf(node: Element): string | undefined {
  const { a, tag } = node;
  const role = attr(a.role).toLowerCase();
  if (roles.has(role)) return role;
  if (tag === "a" && "href" in a) return "link";
  if (tag === "button" || tag === "summary") return "button";
  if (tag === "select") return "multiple" in a ? "listbox" : "combobox";
  if (tag === "input") {
    const type = attr(a.type).toLowerCase();
    if (["submit", "reset", "button", "image"].includes(type)) return "button";
    if (["checkbox", "radio", "hidden", "range", "file"].includes(type)) return type;
    return "textbox";
  }
  if (tag === "textarea" || attr(a.contenteditable).toLowerCase() === "true") return "textbox";
  return;
}

function accessibleName(node: Element, tree: Tree): string {
  const seen = new Set<Element>();
  // Also limit fan-out, including missing IDs. A dense reference graph cannot
  // multiply the per-action work by the number of labels at every hop.
  let remaining = 64;
  function visit(el: Element, hops: number): string {
    if (seen.has(el)) return "";
    seen.add(el);
    const { a, tag } = el;
    let name = "";
    if (hops && a["aria-labelledby"] && remaining > 0) {
      for (const id of a["aria-labelledby"].trim().split(/\s+/, remaining)) {
        if (remaining-- <= 0 || name.length >= 200) break;
        const target = tree.ids.get(id);
        if (target) name += " " + visit(target, hops - 1);
      }
      if (name.trim()) return cap(compact(name));
    }
    if (attr(a["aria-label"])) return attr(a["aria-label"]);
    if (a.id && tree.ids.get(a.id) === el) {
      for (const label of tree.labels.get(a.id) ?? []) {
        if (remaining-- <= 0 || name.length >= 200) break;
        if (label.label) name += " " + label.label;
      }
      if (name.trim()) return cap(compact(name));
    }
    for (let p = el.parent; p; p = p.parent) {
      if (p.tag === "label" && !p.a.for && p.label) return p.label;
    }
    const button = tag === "button" || (tag === "input" &&
      ["button", "submit", "reset"].includes(attr(a.type).toLowerCase()));
    return el.label || (tag === "input" && attr(a.type).toLowerCase() === "image" ? attr(a.alt) : "")
      || attr(a.title) || attr(a.placeholder) || (button ? attr(a.value) : "");
  }
  return visit(node, 8);
}

function selector(node: Element, tree: Tree): Pick<Action, "selector" | "selectorStability"> {
  const { id, name } = node.a;
  if (id && id.length <= 200 && id === clean(id) && tree.ids.get(id) === node
    && /^(?:--|-?[_a-zA-Z\u0080-\u{10ffff}])[\w\u0080-\u{10ffff}-]*$/u.test(id)) {
    return { selector: "#" + id, selectorStability: "id" };
  }
  if (name && name.length <= 200 && name === clean(name) && !/[\n\t]/.test(name) && tree.names.has(name)) {
    return { selector: '[name="' + name.replace(/["\\]/g, "\\$&") + '"]', selectorStability: "name" };
  }
  const path: string[] = [];
  for (let n = node; n.parent; n = n.parent) {
    const tag = /^[a-z][a-z0-9-]{0,63}$/.test(n.tag) ? n.tag : "*";
    path.push(tag + ":nth-of-type(" + n.ordinal + ")");
  }
  return { selector: path.reverse().join(" > "), selectorStability: "positional" };
}

export function actionFor(node: Element, tree: Tree, ctx: Context): Action | undefined {
  const { tag, a } = node;
  const role = roleOf(node);
  if (!role) return;
  const { cfg, result } = ctx;
  if (result.actions.length >= cfg.maxActions) {
    ctx.warn("Action limit reached", true);
    return;
  }
  const action: Action = { ref: "e" + (result.actions.length + 1), tag: attr(tag), role,
    name: accessibleName(node, tree), ...selector(node, tree) };
  if (tag === "a") {
    const href = link(a.href, cfg.baseUrl);
    if (href !== undefined) action.href = href;
  }
  if (fields.has(tag)) {
    const type = tag === "input" ? attr(a.type).toLowerCase() || "text"
      : tag === "button" ? attr(a.type).toLowerCase() || "submit" : tag;
    action.type = type;
    if (a.name !== undefined) action.fieldName = attr(a.name);
    if ("required" in a) action.required = true;
    if (type === "radio" || type === "checkbox") action.checked = "checked" in a;
    if (tag === "input" && (type === "password" || type === "hidden")) {
      const value = a.value ?? "";
      action.value = type === "hidden" && cfg.includeHiddenValues ? attr(value)
        : "[redacted:" + value.length + "]";
    }
  }
  if ("disabled" in a || attr(a["aria-disabled"]).toLowerCase() === "true") action.disabled = true;
  result.actions.push(action);
  return action;
}

export function fieldFor(action: Action): Field {
  const field: Field = { ref: action.ref, name: action.fieldName ?? "",
    type: action.type!, required: !!action.required };
  if (action.disabled) field.disabled = true;
  if (action.checked !== undefined) field.checked = action.checked;
  if (action.tag === "select") field.options = [];
  return field;
}
