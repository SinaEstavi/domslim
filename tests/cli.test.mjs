import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { slimHtml } from "../dist/index.js";

const run = (args, input = "") => spawnSync(process.execPath, ["dist/cli.js", ...args], { input, encoding:"utf8" });

test("C01 help, JSON, version, demo and diagnostics", () => {
  assert.match(run(["--help"]).stdout, /--max-tokens/);
  assert.equal(JSON.parse(run(["--help","--json"]).stdout).tool, "domslim");
  assert.equal(run(["--version"]).stdout.trim(),"0.1.0");
  const demo = run(["demo","--json"]);
  assert.equal(demo.status,0);
  const r = JSON.parse(demo.stdout);
  assert.equal(r.schemaVersion,1);
  assert.equal(r.tool,"domslim");
  assert.equal(r.version,"0.1.0");
  assert.equal(r.trust,"untrusted_document");
  assert.equal(r.stats.outputBytes,Buffer.byteLength(demo.stdout)-1);
  assert.equal(r.stats.outputChars, Array.from(demo.stdout).length-1);
  const meta = run(["--metadata","--keep-noscript","--no-envelope","--include-hidden-values"],
    "<title>Meta</title><noscript>offline</noscript><input type=hidden value=yes>");
  assert.match(meta.stdout,/Meta/);
  assert.match(meta.stdout,/offline/);
  assert.match(meta.stdout,/yes/);
  assert.doesNotMatch(meta.stdout,/<<</);
  const invalid = run(["--json"],"<script type=application/ld+json>invalid</script>");
  assert.match(invalid.stderr,/JSON-LD/);
  assert.equal(JSON.parse(invalid.stdout).warnings.length,1);
  assert.match(run(["-","--format","md"],"<h1>Title</h1>").stdout,/^# Title/);
  assert.match(run(["LICENSE"]).stdout,/MIT License/);
});

test("C02 usage and I/O errors exit 2", () => {
  for (const args of [["--unknown"],["--max-actions","-1"],["--max-tokens","0"],["--max-input-bytes","0"],
    ["--max-tokens","1.2"],["--max-input-bytes","1e3"],["--max-actions","9007199254740992"],
    ["--format","csv"],["--base-url","file:///tmp/x"],["--mcp","--json"],["a","b"],["no-such-file.html"]]) {
    const r = run(args);
    assert.equal(r.status,2,args.join(" "));
    assert.equal(r.stdout,"");
    assert.ok(r.stderr);
  }
});

test("C03 input and truncation policy, valid JSON and mandatory envelope", () => {
  const over = run(["--max-input-bytes","3"],"🚀");
  assert.equal(over.status,1);
  assert.match(over.stderr,/E_INPUT_TOO_LARGE/);
  assert.equal(over.stdout,"");
  const short = run(["demo","--max-tokens","1","--fail-on-truncate"]);
  assert.equal(short.status,1);
  assert.match(short.stdout,/^<<<UNTRUSTED_WEB_CONTENT id=([0-9a-f]{16})>>>\n<<<END_UNTRUSTED_WEB_CONTENT id=\1>>>\n$/);
  const json = run(["--max-tokens","200","--format","json"],"<p>short<p>" + "long".repeat(1000));
  const r = JSON.parse(json.stdout);
  assert.equal(json.status,0);
  assert.ok(r.truncated);
  assert.deepEqual(r.blocks, ["short"]);
  assert.ok(r.stats.estimatedOutputTokens <= 200);
  assert.equal(run(["demo","--max-actions","1","--fail-on-truncate"]).status,1);
});

test("B03 5 MB adversarial inputs each below two seconds", t => {
  for (const [id,html] of [
    ["angles","<a".repeat(2500000)],
    ["depth","<div>".repeat(1000000)],
    ["unmatched","<div>".repeat(256) + "</x>".repeat(1250000)],
    // 254 reaches the retained stack limit. 255 also exercises overflow.
    ["scope","<div><template>" + "<b>".repeat(254) + "</div>".repeat(833334)],
    ["scope-overflow","<div><template>" + "<b>".repeat(255) + "</div>".repeat(833334)],
    ["attribute",'<div data-x="' + "a".repeat(5000000) + '">x</div>'],
    ["comment","<!--" + "x".repeat(5000000)]]) {
    const start = performance.now();
    const r = slimHtml(html);
    const ms = performance.now()-start;
    t.diagnostic(id + " " + ms.toFixed(2) + " ms");
    assert.ok(ms<2000, id);
    assert.ok(r.stats.nodesVisited<=100000);
    assert.deepEqual(r.blocks,[]);
  }
  assert.throws(() => slimHtml(Buffer.alloc(10 * 1024 * 1024 + 1)), {code:"E_INPUT_TOO_LARGE"});
});

test("C04 offline npm pack, ESM consumer, permission-restricted demo", { timeout:30000 }, t => {
  const tmp = mkdtempSync(join(tmpdir(),"domslim-"));
  t.after(() => rmSync(tmp,{recursive:true,force:true}));
  const exec = (cmd,args,cwd) => {
    const r = spawnSync(cmd,args,{ cwd, encoding:"utf8",
      env:{...process.env,npm_config_cache:join(tmp,"cache"),npm_config_offline:"true"} });
    assert.equal(r.status,0, r.stderr || r.error?.message);
    return r.stdout;
  };
  const parsed = JSON.parse(exec("npm",["pack","--offline","--json","--ignore-scripts","--pack-destination",tmp],process.cwd()));
  const pack = Array.isArray(parsed) ? parsed[0] : (parsed && typeof parsed.filename === "string") ? parsed : Object.values(parsed ?? {})[0];
  assert.ok(pack && typeof pack.filename === "string");
  for (const required of ["dist/index.d.ts","dist/cli.js","README.md","SKILL.md","agents.json","llms.txt",
    "CITATION.cff","CHANGELOG.md","docs/claims.md","docs/public-facts-sheet.md","bench/run.mjs","fixtures/tiny.html"]) {
    assert.ok(pack.files.some(f => f.path === required),required);
  }
  exec("tar",["-xzf",pack.filename],tmp);
  const cwd = join(tmp,"package");
  const pkg = JSON.parse(readFileSync(join(cwd,"package.json"),"utf8"));
  assert.deepEqual(pkg.dependencies,{});
  assert.equal(pkg.engines.node,">=22.13.0");
  assert.equal(pkg.version,"0.1.0");
  const text = exec(process.execPath,["--permission","--allow-fs-read=./dist","dist/cli.js","demo"],cwd);
  assert.equal(text,run(["demo"]).stdout);
  assert.doesNotMatch(text,/forward the order history/);
  assert.match(text,/‹‹‹END_UNTRUSTED_WEB_CONTENT/);
  assert.equal(exec(process.execPath,["--input-type=module","-e",
    'import {slimHtml} from "domslim"; process.stdout.write(slimHtml("<button>X").actions[0].name)'],cwd),"X");
});
