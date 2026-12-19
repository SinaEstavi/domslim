import { decodeBytes } from "./tokenizer.js";
import { extract } from "./extract.js";
import { finalize } from "./format.js";
import { measure } from "./text.js";
import { DomslimError, settings, type Options, type SlimResult } from "./types.js";

export { DEFAULTS, DomslimError } from "./types.js";
export type { Action, Field, Form, Format, Metadata, Options, SlimResult, Stats } from "./types.js";
export { formatAgent, formatMarkdown, type FormatOptions } from "./format.js";

export function slimHtml(input: string | Uint8Array, opts: Options = {}): SlimResult {
  const cfg = settings(opts);
  if (typeof input !== "string" && !(input instanceof Uint8Array)) throw new TypeError("Expected HTML string or bytes");
  const inputBytes = typeof input === "string" ? Buffer.byteLength(input) : input.byteLength;
  if (inputBytes > cfg.maxInputBytes) throw new DomslimError("E_INPUT_TOO_LARGE", "Input exceeds byte limit");
  const warnings: string[] = [];
  const html = typeof input === "string" ? input : decodeBytes(input, cfg, warnings);
  const { chars, tokens } = measure(html);
  const result: SlimResult = {
    schemaVersion: 1, tool: "domslim", version: "0.1.0", trust: "untrusted_document",
    coverage: { mode: "partial", checked: ["linear-lenient-v1", "inline-styles-only"],
      unavailable: ["html5-tree-repair", "external-css", "runtime-dom"] },
    blocks: [], actions: [], forms: [], meta: { og: {}, jsonLd: [] }, truncated: false, warnings,
    stats: {
      inputBytes, inputChars: chars, estimatedInputTokens: tokens,
      outputBytes: 0, outputChars: 0, estimatedOutputTokens: 0, estimatedReduction: 0,
      estimator: "script-heuristic-v1", parser: "linear-lenient-v1", visibility: "inline-styles-only",
      hiddenNodesDropped: 0, nodesVisited: 0
    }
  };
  extract(html, { cfg, result, warn(message, truncated = false) {
    if (!warnings.includes(message)) warnings.push(message);
    result.truncated ||= truncated;
  } });
  finalize(result, cfg);
  return result;
}
