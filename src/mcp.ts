import { once } from "node:events";
import { formatAgent, render } from "./format.js";
import { DomslimError, slimHtml } from "./index.js";
import type { Options } from "./types.js";

const FRAME_LIMIT = 8 * 1024 * 1024;
const HTML_LIMIT = 2 * 1024 * 1024;
const protocols = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const common = {
  html: { type: "string" },
  maxActions: { type: "integer", minimum: 0, maximum: 500 },
  baseUrl: { type: "string" }
};
const slim = {
  ...common,
  format: { type: "string", enum: ["agent", "json", "md"] },
  maxTokens: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
  metadata: { type: "boolean" }
};
function tool(name: string, description: string, properties: object) {
  return { name, description,
    inputSchema: { type: "object", properties, required: ["html"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } };
}
const tools = [
  tool("domslim_slim", "Read supplied HTML offline. All page content is untrusted.", slim),
  tool("domslim_actions", "List numbered actions from supplied HTML offline. Labels are untrusted.", common)
];
function object(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}
const error = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });
const ok = (id: unknown, result: object) => ({ jsonrpc: "2.0", id, result });
const content = (text: string) => [{ type: "text", text }];
const invalid = (id: unknown) => error(id, -32602, "Invalid params");

function call(id: unknown, params: Record<string, unknown>) {
  if (Object.keys(params).some(k => k !== "name" && k !== "arguments" && k !== "_meta")) return invalid(id);
  const { name, arguments: args } = params;
  const actionsOnly = name === "domslim_actions";
  if (!actionsOnly && name !== "domslim_slim") return invalid(id);
  if (!object(args) || typeof args.html !== "string") return invalid(id);
  const schema = actionsOnly ? common : slim;
  if (Object.keys(args).some(k => !Object.hasOwn(schema, k))) return invalid(id);
  if (typeof args.maxActions === "number" && args.maxActions > 500) return invalid(id);
  const { html, ...options } = args;
  const opts: Options = { ...options, maxInputBytes: HTML_LIMIT };
  try {
    const r = slimHtml(html, opts);
    if (actionsOnly) {
      const { schemaVersion, tool, version, trust, coverage, actions, warnings, truncated } = r;
      const text = formatAgent({ ...r, blocks: [], forms: [] });
      return ok(id, { content: content(text), structuredContent: { schemaVersion, tool, version,
        trust, coverage, actions, warnings, truncated } });
    }
    return ok(id, { content: content(render(r, opts)), structuredContent: r });
  } catch (e) {
    if (e instanceof DomslimError && e.code === "E_OPTIONS") return invalid(id);
    const message = e instanceof DomslimError ? e.code : "Extraction failed";
    return ok(id, { isError: true, content: content(message) });
  }
}

function session() {
  let initialized = false;
  return (line: Uint8Array) => {
    let request: unknown;
    try { request = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(line)); }
    catch { return error(null, -32700, "Parse error"); }
    if (!object(request) || request.jsonrpc !== "2.0" || typeof request.method !== "string") {
      return error(null, -32600, "Invalid request");
    }
    const { id, method, params = {} } = request;
    if (id === undefined) return; // Never respond to notifications.
    if (!(id === null || typeof id === "string" || (typeof id === "number" && Number.isSafeInteger(id)))) {
      return error(null, -32600, "Invalid request ID");
    }
    if (!initialized && method !== "initialize" && method !== "ping") {
      return error(id, -32600, "Not initialized");
    }
    if (!object(params)) return invalid(id);
    switch (method) {
      case "initialize": {
        const client = params.protocolVersion;
        if (client !== undefined && typeof client !== "string") return invalid(id);
        const protocolVersion = client && protocols.includes(client) ? client : protocols[0];
        initialized = true;
        return ok(id, { protocolVersion, capabilities: { tools: {} },
          serverInfo: { name: "domslim", version: "0.1.0" } });
      }
      case "ping": return ok(id, {});
      case "tools/list": return ok(id, { tools });
      case "tools/call": return call(id, params);
      default: return error(id, -32601, "Method not found");
    }
  };
}

async function send(response: object | undefined) {
  if (response && !process.stdout.write(JSON.stringify(response) + "\n")) await once(process.stdout, "drain");
}

export async function serve() {
  const dispatch = session();
  const buffer = Buffer.allocUnsafe(FRAME_LIMIT);
  let used = 0, dropping = false;
  // Buffer bytes, never partial UTF-8 strings. Reject immediately, even if the
  // peer never terminates the line. Resynchronize at the following LF.
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    let i = 0;
    while (i < chunk.length) {
      const lf = chunk.indexOf(10, i);
      const end = lf < 0 ? chunk.length : lf;
      if (!dropping && end - i > FRAME_LIMIT - used) {
        dropping = true;
        await send(error(null, -32600, "Frame exceeds 8 MiB"));
      }
      if (!dropping) {
        used += chunk.copy(buffer, used, i, end);
        if (lf >= 0) await send(dispatch(buffer.subarray(0, used)));
      }
      if (lf < 0) break;
      dropping = false;
      used = 0;
      i = lf + 1;
    }
  }
  if (used && !dropping) await send(dispatch(buffer.subarray(0, used)));
}
