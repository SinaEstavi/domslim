# Contributing to domslim

Thanks for helping keep `domslim` fast, deterministic, and zero-dependency.

## Prerequisites

- Node.js `>=22.13.0`
- Zero runtime dependencies (`dependencies: {}` in `package.json` is a hard requirement)

## Local Workflow

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
npm run demo
npm run bench
```

Verify packaging stays lean (`< 60 KB` packed, zero `.webp`/`.png` files):

```sh
npm pack --dry-run --ignore-scripts --json
```

## Guidelines

- **Tests required:** Every bug fix or parser/extractor behavior change must include a minimal synthetic test in `tests/*.test.mjs`.
- **Keep docs in sync:** `tests/docs.test.mjs` asserts that `README.md` contains the exact `demo` output and that the `<!-- bench -->` table matches `docs/public-facts-sheet.md` and live `fixtures/*.html` stats.
- **Adversarial & bounded safety:** Keep parsing linear and bounded (`B03` verifies 5 MB adversarial inputs stay well below 2 seconds). Never add network calls, child processes, or dynamic code execution.
- **Security bugs:** Do not open a public issue or PR for security vulnerabilities; follow [`SECURITY.md`](SECURITY.md).
- **Community standards:** All participation is governed by [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).
