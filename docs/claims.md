# Evidence for domslim 0.1.0

Run `npm test` after installing the pinned development tree. Test names begin with the IDs below. These checks characterize the supplied fixtures and implementation. They give no assurance that arbitrary page data is safe.

| Public statement | Evidence |
| --- | --- |
| Sina Estavi, MIT, ESM, Node ≥22.13.0, zero runtime npm dependencies, typed exports | [Package metadata](../package.json), [license](../LICENSE), C04, [library](../src/index.ts) |
| Offline CLI, HTML string or byte input, no page execution or fetch, demo with reads limited to dist | C01, C04, P02, P06, M02, [CLI](../src/cli.ts), [MCP](../src/mcp.ts) |
| Single forward token scan, lenient stack, raw/RCDATA, script double escapes, bogus comments, void and scoped closes | P01–P02, P07, B02–B03, [tokenizer](../src/tokenizer.ts), [stack](../src/tree.ts) |
| Static visibility only, including shadow modes, noscript, datalists, closed dialogs and details, inline hiding, sr-only text and retained class names | P03–P04, P07 |
| Core entities and charset selection, including replacement scalars, meta overrides and BOM priority | P05–P06, [character table](../src/entities.ts) |
| Untrusted framing, delimiter escaping, ANSI and bidi filtering, preserved joiners and RTL, visible page instructions can remain | S01, C03–C04, P07, [synthetic demo](../src/demo.ts) |
| Escaped block prefixes in agent and Markdown, quoted hrefs, Unicode line separator normalization | S04–S05, M01, [formatter](../src/format.ts) |
| Redaction defaults, display caps, URL treatment, no blanket secret removal | S02–S03, C01, [text filtering](../src/text.ts), [action extraction](../src/actions.ts) |
| Numbered controls, bounded names, role support, selector hints, fields and option lists | A01–A03, A05, P03, [actions](../src/actions.ts), [form association](../src/extract.ts) |
| Metadata, OG allowlist, JSON-LD warning and size or depth limits | A04, P06, [metadata](../src/metadata.ts) |
| Resource defaults, typed errors, truncation, mandatory overhead, counters and estimated reduction including negative values | B01–B04, C02–C03, [options](../src/types.ts), [formatter](../src/format.ts) |
| CLI flags, JSON identity, exit statuses, Markdown, exact demo text | C01–C04, D01, [CLI](../src/cli.ts) |
| Newline-delimited MCP, negotiated versions, strict tool arguments, 2 MiB HTML, 8 MiB frame ceiling and error handling | M01–M05, [server](../src/mcp.ts) |
| Synthetic byte, character, estimated-token and median figures, including growth on tiny input | B01, D01, [benchmark](../bench/run.mjs), [corpus](../fixtures/), [method](public-facts-sheet.md) |
| Optional agent discovery files, local configuration and package contents | D01, C04, [manifest](../agents.json), [skill](../SKILL.md) |

Test sources are [extraction](../tests/extract.test.mjs), [CLI and packing](../tests/cli.test.mjs), [stdio](../tests/mcp.test.mjs) and [documentation](../tests/docs.test.mjs). The comparison-tool names in the skill describe user symptoms. No comparative performance, completeness, browser conformance, prompt-injection detection or universal compression claim is made.

by Sina Estavi · sinaestavi.com
