export type Format = "agent" | "json" | "md";
export interface Options {
  format?: Format;
  baseUrl?: string;
  metadata?: boolean;
  envelope?: boolean;
  envelopeId?: string;
  keepNoscript?: boolean;
  includeHiddenValues?: boolean;
  maxInputBytes?: number;
  maxNodes?: number;
  maxAttrsPerElement?: number;
  maxAttrValueLen?: number;
  maxActions?: number;
  maxJsonLdBytes?: number;
  maxTokens?: number;
}
export const DEFAULTS = Object.freeze({
  format: "agent" as Format, metadata: false, envelope: true,
  keepNoscript: false, includeHiddenValues: false,
  maxInputBytes: 10 * 1024 * 1024, maxNodes: 100_000,
  maxAttrsPerElement: 128, maxAttrValueLen: 8192, maxActions: 500,
  maxJsonLdBytes: 256 * 1024
});
export type Settings = Required<Pick<Options, keyof typeof DEFAULTS>> & Options;
export class DomslimError extends Error {
  constructor(public readonly code: "E_INPUT_TOO_LARGE" | "E_OPTIONS", message: string) {
    super(message);
    this.name = "DomslimError";
  }
}

export function settings(opts: Options): Settings {
  const cfg = { ...DEFAULTS, ...opts };
  const bad = (key: string): never => { throw new DomslimError("E_OPTIONS", "Invalid " + key); };
  for (const [key, value] of Object.entries(cfg)) {
    if (key === "maxTokens" || (Object.hasOwn(DEFAULTS, key) && key.startsWith("max"))) {
      if (typeof value !== "number" || !Number.isSafeInteger(value) || value < (key === "maxActions" ? 0 : 1)) bad(key);
    } else if (key === "format") {
      if (typeof value !== "string" || !["agent", "json", "md"].includes(value)) bad(key);
    } else if (key === "baseUrl") {
      if (typeof value !== "string" || value.length > 8192 || !URL.canParse(value)
        || !["https:", "http:"].includes(new URL(value).protocol)) bad(key);
    } else if (key === "envelopeId") {
      if (typeof value !== "string" || !/^[a-f0-9]{16}$/.test(value)) bad(key);
    } else if (!Object.hasOwn(DEFAULTS, key) || typeof value !== "boolean") bad(key);
  }
  return cfg;
}

export interface Action {
  ref: string;
  tag: string;
  role: string;
  name: string;
  selector: string;
  selectorStability: "id" | "name" | "positional";
  href?: string;
  type?: string;
  fieldName?: string;
  value?: string;
  disabled?: boolean;
  required?: boolean;
  checked?: boolean;
}
export interface Field {
  ref: string;
  name: string;
  type: string;
  required: boolean;
  disabled?: boolean;
  checked?: boolean;
  options?: string[];
}
export interface Form {
  ref: string;
  action: string;
  method: string;
  fields: Field[];
}
export interface Metadata {
  title?: string;
  lang?: string;
  dir?: string;
  canonical?: string;
  og: Record<string, string>;
  jsonLd: unknown[];
}
export interface Stats {
  inputBytes: number;
  outputBytes: number;
  inputChars: number;
  outputChars: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedReduction: number;
  estimator: "script-heuristic-v1";
  parser: "linear-lenient-v1";
  visibility: "inline-styles-only";
  hiddenNodesDropped: number;
  nodesVisited: number;
}
export interface SlimResult {
  schemaVersion: 1;
  tool: "domslim";
  version: "0.1.0";
  trust: "untrusted_document";
  coverage: { mode: "partial"; checked: string[]; unavailable: string[] };
  blocks: string[];
  actions: Action[];
  forms: Form[];
  meta: Metadata;
  truncated: boolean;
  warnings: string[];
  stats: Stats;
}
export interface Context {
  cfg: Settings;
  result: SlimResult;
  warn(message: string, truncated?: boolean): void;
}
