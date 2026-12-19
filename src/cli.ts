#!/usr/bin/env node
import { createReadStream } from "node:fs";
import { parseArgs } from "node:util";
import { demo } from "./demo.js";
import { render } from "./format.js";
import { serve } from "./mcp.js";
import { slimHtml, DomslimError } from "./index.js";
import { settings, type Format, type Options } from "./types.js";

const usage = [
  "domslim [file|-] [--format agent|json|md] [--json] [--max-tokens N] [--max-actions N]",
  "        [--base-url URL] [--max-input-bytes N] [--metadata] [--keep-noscript]",
  "        [--include-hidden-values] [--no-envelope] [--fail-on-truncate]",
  "domslim demo [--format agent|json|md]",
  "domslim --mcp",
  "domslim --help [--json] | --version",
  "Omit the file to read stdin. Page text and action labels are untrusted."
].join("\n");
const str = { type: "string" } as const;
const bool = { type: "boolean" } as const;
function number(value: string) {
  if (!/^[0-9]+$/.test(value)) throw new DomslimError("E_OPTIONS", "Expected an unsigned integer");
  return Number(value);
}
async function read(file: string | undefined, cap: number) {
  const source = file && file !== "-" ? createReadStream(file) : process.stdin;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of source as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > cap) throw new DomslimError("E_INPUT_TOO_LARGE", "Input exceeds byte limit");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}
async function main() {
  const { values: v, positionals } = parseArgs({ allowPositionals: true, options: {
    format: str, json: bool, "max-tokens": str, "max-actions": str, "base-url": str,
    "max-input-bytes": str, metadata: bool, "keep-noscript": bool, "include-hidden-values": bool,
    "no-envelope": bool, "fail-on-truncate": bool, mcp: bool, help: bool, version: bool
  } });
  if (positionals.length > 1 || (v.json && v.format && v.format !== "json")
    || ((v.mcp || v.version) && process.argv.length !== 3)
    || (v.help && (positionals.length || Object.keys(v).some(k => k !== "help" && k !== "json")))) {
    throw new DomslimError("E_OPTIONS", "Invalid command combination");
  }
  if (v.mcp) return serve();
  if (v.version) { process.stdout.write("0.1.0\n"); return; }
  if (v.help) {
    process.stdout.write((v.json ? JSON.stringify({ schemaVersion: 1, tool: "domslim", version: "0.1.0", usage }) : usage) + "\n");
    return;
  }
  const opt: Options = { format: (v.json ? "json" : v.format ?? "agent") as Format,
    envelope: !v["no-envelope"], metadata: !!v.metadata, keepNoscript: !!v["keep-noscript"],
    includeHiddenValues: !!v["include-hidden-values"] };
  if (v["base-url"] !== undefined) opt.baseUrl = v["base-url"];
  if (v["max-input-bytes"] !== undefined) opt.maxInputBytes = number(v["max-input-bytes"]);
  if (v["max-actions"] !== undefined) opt.maxActions = number(v["max-actions"]);
  if (v["max-tokens"] !== undefined) opt.maxTokens = number(v["max-tokens"]);
  const cfg = settings(opt);
  const file = positionals[0];
  if (file === "demo") opt.envelopeId = "0123456789abcdef";
  const result = slimHtml(file === "demo" ? demo : await read(file, cfg.maxInputBytes), opt);
  process.stdout.write(render(result, opt) + "\n");
  for (const warning of result.warnings) process.stderr.write("domslim: " + warning + "\n");
  if (result.truncated) process.stderr.write("domslim: Output truncated\n");
  if (result.truncated && v["fail-on-truncate"]) process.exitCode = 1;
}

main().catch((err: unknown) => {
  const code = err instanceof DomslimError ? err.code : "E_USAGE_OR_IO";
  process.stderr.write("domslim: " + code + (err instanceof DomslimError ? " " + err.message : " See --help") + "\n");
  process.exitCode = code === "E_INPUT_TOO_LARGE" ? 1 : 2;
});
