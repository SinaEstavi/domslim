import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { formatAgent, slimHtml } from "../dist/index.js";

const corpus = new URL("../fixtures/", import.meta.url);
const files = readdirSync(corpus).filter(f => f.endsWith(".html")).sort();
assert.ok(files.length);
console.log("Node " + process.version + " · " + process.platform + "/" + process.arch
  + " · default agent · 10 warm-ups + 51 measured calls per file");
console.log("| Synthetic HTML | Bytes in → out | Chars in → out | Est. tokens in → out | Median ms |");
console.log("| --- | ---: | ---: | ---: | ---: |");
for (const file of files) {
  const bytes = readFileSync(new URL(file, corpus));
  const samples = [];
  let stats;
  for (let i = -10; i < 51; i++) {
    const start = performance.now();
    const result = slimHtml(bytes);
    const text = formatAgent(result);
    const elapsed = performance.now() - start;
    if (i >= 0) samples.push(elapsed);
    assert.equal(result.truncated, false);
    stats = result.stats;
    assert.equal(stats.inputBytes, bytes.length);
    assert.equal(stats.outputBytes, Buffer.byteLength(text));
    assert.equal(stats.outputChars, Array.from(text).length);
  }
  const median = samples.sort((a,b) => a-b)[25];
  const { inputBytes, outputBytes, inputChars, outputChars, estimatedInputTokens, estimatedOutputTokens } = stats;
  console.log("| " + file + " | " + inputBytes + " → " + outputBytes + " | " + inputChars + " → " +
    outputChars + " | " + estimatedInputTokens + " → " + estimatedOutputTokens + " | " + median.toFixed(3) + " |");
}
