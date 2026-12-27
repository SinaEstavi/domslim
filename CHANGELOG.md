# Changelog

All notable changes to `domslim` are documented in this file.

## [Unreleased]

### Packaging & Release Infrastructure
- Excluded `docs/architecture-blueprint.webp` from the published npm tarball (`package.json` `"files"` now lists explicit text docs `docs/claims.md` and `docs/public-facts-sheet.md` plus `SECURITY.md`), cutting packed tarball size by >85%.
- Added `.github/workflows/release.yml` for npm OIDC Trusted Publishing (`--provenance`), tag-version validation, `<120 KB` tarball & binary-asset guard, and automated GitHub Releases.
- Added `SECURITY.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `.github/ISSUE_TEMPLATE/`, `.github/dependabot.yml`, and `.github/FUNDING.yml`.
- Updated `README.md` with first-screen measured benchmark table, live demo output, badges, `npx` quickstart, and stdio MCP snippet.

## [0.1.0]

- Added offline HTML reading blocks, numbered actions, form fields and page metadata.
- Added untrusted agent framing, Unicode filtering, input redaction and resource limits.
- Added ESM library types, CLI formats, the bundled demo and two stdio MCP tools.
- Added synthetic benchmarks, package tests and agent discovery files.

See [evidence and limitations](docs/claims.md).
