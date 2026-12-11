// Harness shim, not routing. Loaded identically in configurations A, B and Best by
// harbor_agent/copperline_pi.py.
//
// Why: free tiers limit requests per minute per project or per key.
// - Gemini 3.8 Flash: 5 per minute per project (observed 2026-12-11, quotaId
//   GenerateRequestsPerMinutePerProjectPerModel-FreeTier, quotaValue 5). Google's 429 text says
//   "check your plan and billing details", and Pi 1.8.0's retry classifier treats any error
//   mentioning "billing" as permanent (pi-ai/dist/utils/retry.js), so one 429 ends the task.
// - NVIDIA NIM: 40 per minute per key (build.nvidia.com free tier). The trials share one key, and
//   Pi gives up after 3 quick retries of a 429.
//
// What it does: before each provider request, it asks the host pacer (scripts/pacer_server.py, via
// PACER_URL) for a slot for the payload's kind and waits until then. Slots are kept per kind:
// `contents` means a Gemini generateContent request, `messages` means an OpenAI-compatible request
// (NIM in our pool). All trials and sub-agents therefore share one spacing per kind. If the server
// cannot be reached, a local slot file is used instead. It never changes the payload.
import { mkdirSync, readFileSync, renameSync, rmdirSync, writeFileSync } from "node:fs";

const INTERVALS: Record<string, number> = {
  gemini: Number(process.env.PACER_GEMINI_MIN_INTERVAL_MS ?? 13000),
  "openai-compat": Number(process.env.PACER_OPENAI_MIN_INTERVAL_MS ?? 1600),
};
const URL_BASE = process.env.PACER_URL ?? "";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function kindOf(payload: any): string | null {
  if (!payload || typeof payload !== "object") return null;
  if (Array.isArray(payload.contents)) return "gemini";
  if (Array.isArray(payload.messages)) return "openai-compat";
  return null;
}

async function reserveLocal(kind: string, interval: number): Promise<number> {
  const slotFile = `/tmp/pacer-${kind}.slot`;
  const lock = `/tmp/pacer-${kind}.lock`;
  for (let i = 0; ; i++) {
    try { mkdirSync(lock); break; } catch {
      if (i > 400) { try { rmdirSync(lock); } catch { /* raced */ } }
      await sleep(50);
    }
  }
  try {
    let last = 0;
    try { last = Number(readFileSync(slotFile, "utf8")) || 0; } catch { /* first */ }
    const now = Date.now();
    const slot = Math.max(now, last + interval);
    const tmp = `${slotFile}.${process.pid}`;
    writeFileSync(tmp, String(slot), { mode: 0o666 });
    renameSync(tmp, slotFile);
    return slot - now;
  } finally {
    try { rmdirSync(lock); } catch { /* gone */ }
  }
}

async function reserve(kind: string, interval: number): Promise<number> {
  if (URL_BASE) {
    try {
      const r = await fetch(`${URL_BASE}/reserve?key=${kind}&interval_ms=${interval}`, { signal: AbortSignal.timeout(3000) });
      if (r.ok) return Number((await r.json()).wait_ms) || 0;
    } catch { /* fall back */ }
  }
  return reserveLocal(kind, interval);
}

export default function (pi: any) {
  pi.on("before_provider_request", async (event: any) => {
    const kind = kindOf(event?.payload);
    if (!kind) return undefined;
    const interval = INTERVALS[kind];
    if (!(interval > 0)) return undefined;
    const wait = await reserve(kind, interval);
    if (wait > 0) await sleep(wait);
    return undefined;
  });
}
