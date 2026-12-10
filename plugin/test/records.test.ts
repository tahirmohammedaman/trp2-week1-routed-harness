// node --test plugin/test/   (Node >= 22.18 strips TypeScript types natively)
import { test } from "node:test";
import assert from "node:assert/strict";
import { cacheEvidence, hasUsageBlock, payloadSummary, rawCachedFrom, recordCall, type CacheLedger } from "../src/records.ts";

test("evidence: Groq-like model, two cacheable calls, no cache hit -> never (observed 2026-12-09)", () => {
  const l: CacheLedger = {};
  recordCall(l, "groq/openai/gpt-oss-20b", { input: 3162, cacheRead: 0, output: 21 }, null, 1);
  assert.equal(cacheEvidence(l, "groq/openai/gpt-oss-20b"), "unconfirmed");
  recordCall(l, "groq/openai/gpt-oss-20b", { input: 3195, cacheRead: 0, output: 25 }, null, 2);
  assert.equal(cacheEvidence(l, "groq/openai/gpt-oss-20b"), "never");
});

test("evidence: Gemini-like model, cold then warm -> reported; cold again after a switch-back -> unconfirmed", () => {
  const l: CacheLedger = {};
  const m = "google/gemini-3.8-flash";
  recordCall(l, m, { input: 7693, cacheRead: 0, output: 76 }, 4096, 1);
  recordCall(l, m, { input: 2138, cacheRead: 5639, output: 64 }, 4096, 2);
  assert.equal(cacheEvidence(l, m), "reported");
  recordCall(l, m, { input: 7927, cacheRead: 0, output: 47 }, 4096, 3);
  assert.equal(cacheEvidence(l, m), "unconfirmed"); // hits seen before, so not "never"
});

test("evidence: calls below the minimum cacheable prefix do not count towards 'never'", () => {
  const l: CacheLedger = {};
  recordCall(l, "google/gemini-3.1-flash-lite", { input: 430, cacheRead: 0 }, 4096, 1);
  recordCall(l, "google/gemini-3.1-flash-lite", { input: 452, cacheRead: 0 }, 4096, 2);
  assert.equal(cacheEvidence(l, "google/gemini-3.1-flash-lite"), "unconfirmed");
});

test("raw cached field is found under each provider's own name", () => {
  assert.deepEqual(rawCachedFrom({ usageMetadata: { promptTokenCount: 7782, cachedContentTokenCount: 5705 } }), { n: 5705, field: "usageMetadata.cachedContentTokenCount" });
  assert.deepEqual(rawCachedFrom({ usage: { prompt_tokens: 2809, prompt_tokens_details: { cached_tokens: 2560 } } }), { n: 2560, field: "usage.prompt_tokens_details.cached_tokens" });
  assert.deepEqual(rawCachedFrom({ usage: { input_tokens: 6000, cache_read_input_tokens: 54000 } }), { n: 54000, field: "usage.cache_read_input_tokens" });
  // Observed Groq shape: a usage block with no cached field at all
  const groq = { usage: { prompt_tokens: 2809, completion_tokens: 64, completion_tokens_details: { reasoning_tokens: 56 } } };
  assert.equal(rawCachedFrom(groq), null);
  assert.equal(hasUsageBlock(groq), true);
});

test("payload summary: same system prompt and history give the same hashes; thinking is detected", () => {
  const sys = { parts: [{ text: "handbook" }] };
  const a = payloadSummary({ systemInstruction: sys, contents: [{ role: "user", parts: [{ text: "q1" }] }, { role: "model", parts: [{ text: "a1", thoughtSignature: "x" }] }, { role: "user", parts: [{ text: "q2" }] }] });
  const b = payloadSummary({ systemInstruction: sys, contents: [{ role: "user", parts: [{ text: "q1" }] }, { role: "model", parts: [{ text: "a1", thoughtSignature: "x" }] }, { role: "user", parts: [{ text: "q3" }] }] });
  assert.equal(a.system_sha, b.system_sha);
  assert.equal(a.history_sha, b.history_sha);
  assert.equal(a.messages, 3);
  assert.equal(a.has_thinking, true);
  const oa = payloadSummary({ messages: [{ role: "system", content: "handbook" }, { role: "user", content: "q1" }] });
  assert.equal(oa.messages, 1);
  assert.notEqual(oa.system_sha, null);
  assert.equal(oa.has_thinking, false);
});
