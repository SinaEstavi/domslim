# domslim 0.1.0 · public facts

domslim reads supplied static HTML offline and returns reading blocks, numbered controls, form fields and page metadata. The Node.js ESM package provides a CLI, a typed library and two stdio MCP tools. It requires Node ≥22.13.0 and declares zero runtime dependencies. MIT licensed.

The default agent view frames untrusted page data. It does not detect or prevent prompt injection. It removes inline-hidden text, keeps visible instructions, preserves ZWNJ and ZWJ, and marks RTL blocks. External CSS and Tailwind classes are not evaluated. It does not launch a browser, fetch URLs, perform actions or reproduce the full HTML5 tree builder.

The CLI and library accept up to 10 MiB by default. The MCP server accepts HTML strings up to 2 MiB in frames up to 8 MiB. Password values stay redacted. Hidden input values are redacted by default. Other content can contain sensitive data.

## One reproducible run

Run `npm run bench` from the built source checkout. The [benchmark](../bench/run.mjs) reads the four [synthetic fixtures](../fixtures/) before timing, then measures extraction and default agent rendering, including framing. The files cover a Persian article, a tool catalog, a checkout form and a tiny paragraph.

<!-- bench -->
Node v26.7.0 · darwin/arm64 · default agent · 10 warm-ups + 51 measured calls per file

| Synthetic HTML | Bytes in → out | Chars in → out | Est. tokens in → out | Median ms |
| --- | ---: | ---: | ---: | ---: |
| article-rtl.html | 1194 → 687 | 960 → 489 | 336 → 203 | 0.104 |
| catalog.html | 9598 → 1648 | 9585 → 1636 | 2402 → 414 | 0.285 |
| checkout.html | 1802 → 617 | 1800 → 615 | 451 → 155 | 0.093 |
| tiny.html | 22 → 114 | 22 → 114 | 6 → 29 | 0.007 |
<!-- /bench -->

Bytes use UTF-8 for these fixtures. Chars count Unicode code points. The estimates use `ceil(ASCII_or_Latin / 4 + other / 1.5)`. The byte reduction in `stats` is zero for empty input and otherwise `1 - outputBytes / inputBytes`. Framing can make small pages larger. No model tokenizer, network time, cold startup or real-site sample is measured. Timings vary by machine and run.

Use [claim evidence](claims.md) and the [reproduction instructions](../README.md) when citing these figures.

by Sina Estavi · sinaestavi.com
