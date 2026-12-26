# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `0.1.x` (latest) | Yes |
| Earlier snapshots | No — upgrade to latest release |

## Reporting a Vulnerability

**Do NOT open a public GitHub issue, PR, or discussion for suspected security vulnerabilities.**

1. Preferred: use **GitHub Private Vulnerability Reporting** via the repository's **Security → Advisories → Report a vulnerability** tab.
2. Fallback: email `hello@sinaestavi.com` with subject `[SECURITY] domslim` containing only a minimal synthetic reproduction (never real credentials, private HTML sessions, or customer data).

We acknowledge reports within `72` hours and coordinate disclosure before publishing a fix and regression test.

## Security Guarantees & Trust Boundary

- **Offline by default:** zero telemetry, zero update pings, zero network requests, and zero script execution. Both the CLI and stdio MCP server reject URL fetching (`--base-url` resolves relative links only; MCP rejects `url` and `path` arguments).
- **Fail-closed resource ceilings:** bounded input size (`10 MiB` CLI/library default; `2 MiB` HTML / `8 MiB` frame on MCP), bounded node count (`100,000`), bounded attribute counts/lengths, and bounded JSON-LD size/depth fail closed or truncate deterministically.
- **Untrusted content framing, not prompt-injection detection:** `domslim` removes inline-hidden text, redacts password/hidden input values by default, strips ANSI/control/bidi characters, and escapes envelope delimiter imitations — but visible instructions in the page can survive, external CSS/Tailwind classes are not evaluated, and extracted HTML must always be treated as untrusted data. See [`README.md`](README.md#parsing-privacy-and-limits) and [`docs/claims.md`](docs/claims.md) for exact boundaries.
