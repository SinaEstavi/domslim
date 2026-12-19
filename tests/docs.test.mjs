import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { slimHtml } from "../dist/index.js";

const read = file => readFileSync(file, "utf8");

test("D01 exact demo, fixture counts, identical published tables and discovery files", () => {
  const readme = read("README.md");
  const facts = read("docs/public-facts-sheet.md");
  const demo = execFileSync(process.execPath, ["dist/cli.js","demo"], {encoding:"utf8"});
  assert.ok(readme.includes("```text\n" + demo + "```"));
  const table = text => text.split("<!-- bench -->")[1].split("<!-- /bench -->")[0];
  assert.equal(table(readme), table(facts));
  for (const file of readdirSync("fixtures").filter(f => f.endsWith(".html"))) {
    const stats = slimHtml(readFileSync("fixtures/" + file)).stats;
    const line = table(facts).split("\n").find(s => s.startsWith("| " + file + " |"));
    const row = line.split("|").slice(2,-1).map(x => x.trim());
    assert.deepEqual(row.slice(0,3), [stats.inputBytes + " → " + stats.outputBytes,
      stats.inputChars + " → " + stats.outputChars,
      stats.estimatedInputTokens + " → " + stats.estimatedOutputTokens]);
    assert.ok(Number(row[3]) >= 0);
  }
  const pkg = JSON.parse(read("package.json"));
  const manifest = JSON.parse(read("agents.json"));
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.mcp.command, pkg.name);
  assert.deepEqual(manifest.mcp.tools, ["domslim_slim","domslim_actions"]);
  for (const file of ["SKILL.md","llms.txt","CITATION.cff","CHANGELOG.md","docs/claims.md"]) {
    assert.ok(read(file).length > 100);
  }
});
