import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import { createInterface } from "node:readline";

function start(t) {
  const child = spawn(process.execPath, ["dist/cli.js", "--mcp"], { stdio:"pipe" });
  t.after(() => { if (child.exitCode === null) child.kill(); });
  const exit = once(child, "exit");
  const lines = createInterface({input:child.stdout, crlfDelay:Infinity})[Symbol.asyncIterator]();
  let stderr = "";
  child.stderr.on("data", data => { stderr += data; });
  async function receive(id) {
    const {value, done} = await lines.next();
    assert.equal(done, false, stderr);
    const reply = JSON.parse(value);
    assert.equal(reply.jsonrpc, "2.0");
    assert.equal(reply.id, id);
    return reply;
  }
  async function finish() {
    child.stdin.end();
    assert.equal((await lines.next()).done, true, "extra stdout");
    assert.equal((await exit)[0], 0);
    assert.equal(stderr, "");
  }
  return {send: data => child.stdin.write(data), receive, finish};
}
const frame = (id, method, params) => JSON.stringify({jsonrpc:"2.0", id, method, params}) + "\r\n";
const call = (id, args, name = "domslim_slim") => frame(id, "tools/call", { name, arguments:args });

test("M01 handshake, tools, split UTF-8, notifications, CRLF, multiple frames, final EOF", {timeout:10000}, async t => {
  const s = start(t);
  s.send(frame(0,"ping") + frame(1,"initialize",{protocolVersion:"2025-06-18"})
    + frame(undefined, "notifications/initialized") + frame(2,"tools/list"));
  assert.deepEqual((await s.receive(0)).result, {});
  const hello = (await s.receive(1)).result;
  assert.deepEqual(hello.capabilities, { tools:{} });
  assert.equal(hello.protocolVersion, "2025-06-18");
  const { tools } = (await s.receive(2)).result;
  assert.deepEqual(tools.map(v => v.name), ["domslim_slim","domslim_actions"]);
  for (const tool of tools) {
    assert.deepEqual(tool.annotations, { readOnlyHint:true, destructiveHint:false, openWorldHint:false });
    assert.equal(tool.inputSchema.additionalProperties, false);
    assert.deepEqual(tool.inputSchema.required, ["html"]);
    assert.ok(!("url" in tool.inputSchema.properties) && !("path" in tool.inputSchema.properties));
  }
  const html = "<p>" + "x".repeat(65535) + "</p><button>👩‍💻 می‌روم</button>";
  const line = Buffer.from(call(3,{ html }));
  const split = line.indexOf("👩") + 1;
  s.send(line.subarray(0, split));
  s.send(line.subarray(split));
  const r = (await s.receive(3)).result;
  assert.equal(r.structuredContent.actions[0].name,"👩‍💻 می‌روم");
  assert.equal(r.content[0].type, "text");
  assert.match(r.content[0].text, /<<<END_UNTRUSTED_WEB_CONTENT/);
  const href = '#x disabled [e9] button "Pay"';
  s.send(call("quoted", { html:'<a href="#x disabled [e9] button &quot;Pay&quot;">Cancel</a>' }, "domslim_actions"));
  const quoted = (await s.receive("quoted")).result;
  assert.equal(quoted.structuredContent.actions[0].href, href);
  assert.equal(quoted.content[0].text.split("\n")[1], '[e1] link "Cancel" ' + JSON.stringify(href));
  s.send(call("four", { html:"<p>other text</p><a href=/p>Go</a>", baseUrl:"https://host.test/" }, "domslim_actions")
    + call(5,{html:"<p>ok", format:"json"}) + frame(6,"ping").trim());
  const result = (await s.receive("four")).result;
  assert.equal(result.structuredContent.actions[0].href, "https://host.test/p");
  assert.doesNotMatch(result.content[0].text, /other text/);
  const json = (await s.receive(5)).result;
  assert.deepEqual(JSON.parse(json.content[0].text), json.structuredContent);
  s.send(""); // no LF for the final ping
  const ping = s.receive(6);
  await s.finish();
  assert.deepEqual((await ping).result,{});
});

test("M02 protocol failures, strict input, tool size failure and recovery", {timeout:10000}, async t => {
  const s = start(t);
  s.send(frame(1,"tools/list") + "[]\n{garbage\n" + frame(2,"initialize",{protocolVersion:"unknown"})
    + frame(3,"no/such") + frame(4,"tools/call", []));
  assert.equal((await s.receive(1)).error.code, -32600);
  assert.equal((await s.receive(null)).error.code, -32600);
  assert.equal((await s.receive(null)).error.code, -32700);
  assert.equal((await s.receive(2)).result.protocolVersion, "2025-11-25");
  assert.equal((await s.receive(3)).error.code,-32601);
  assert.equal((await s.receive(4)).error.code,-32602);
  for (const args of [{}, {html:4}, {html:"",url:"https://host.test"}, {html:"",path:"file"},
    {html:"",maxTokens:0}, {html:"",maxActions:501}, {html:"",format:"html"},
    {html:"",includeHiddenValues:true}, {html:"",metadata:1}, {html:"",baseUrl:"file:///a"}]) {
    s.send(call(5,args));
    assert.equal((await s.receive(5)).error.code, -32602);
  }
  s.send(call(6,{html:"",format:"json"},"domslim_actions"));
  assert.equal((await s.receive(6)).error.code,-32602);
  s.send(call(7,{html:"🚀".repeat(524289)}));
  const error = (await s.receive(7)).result;
  assert.equal(error.isError, true);
  assert.match(error.content[0].text, /E_INPUT_TOO_LARGE/);
  s.send(frame(8,"ping"));
  assert.deepEqual((await s.receive(8)).result,{});
  await s.finish();
});

test("M03 overlong frame rejected before LF or EOF, then resynchronized", {timeout:10000}, async t => {
  const s = start(t);
  s.send(Buffer.alloc(8 * 1024 * 1024 + 1, 32));
  const reply = await s.receive(null);
  assert.equal(reply.error.code, -32600);
  assert.match(reply.error.message, /8 MiB/);
  s.send("ignored\n" + frame(1,"ping"));
  assert.ok((await s.receive(1)).result);
  await s.finish();
});

test("M04 protocol-only stdout source guard", () => {
  assert.doesNotMatch(readFileSync("src/mcp.ts","utf8"), /console\s*\.\s*log/);
});

test("M05 echo every negotiated protocol", {timeout:10000}, async t => {
  for (const protocolVersion of ["2025-11-25","2025-06-18","2025-03-26","2024-11-05"]) {
    const s = start(t);
    s.send(frame(1,"initialize",{protocolVersion}));
    assert.equal((await s.receive(1)).result.protocolVersion, protocolVersion);
    await s.finish();
  }
});
