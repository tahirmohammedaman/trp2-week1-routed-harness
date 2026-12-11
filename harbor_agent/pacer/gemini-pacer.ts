// Harness shim, not routing. Loaded identically in configurations A, B and Best by
// harbor_agent/copperline_pi.py.
//
// Why: the Gemini API free tier allows 5 generate requests per minute per project per model for
// gemini-3.8-flash. We observed this on 2026-12-11: quotaId
// GenerateRequestsPerMinutePerProjectPerModel-FreeTier, quotaValue 5. Google's 429 text says
// "check your plan and billing details", and Pi 1.8.0's retry classifier treats any error
// mentioning "billing" as permanent (pi-ai/dist/utils/retry.js), so one 429 ends the task.
//
// What it does: before each request whose payload is a Gemini generateContent request (it has
// `contents`), it waits until at least PACER_GEMINI_MIN_INTERVAL_MS (default 13000) has passed
// since the previous Gemini request from any Pi process sharing PACER_DIR. Sub-agents spawned by
// route_subtask count too. Slots are reserved in a small file under a mkdir lock. It never changes
// the payload; requests to other providers pass straight through.
import { existsSync, mkdirSync, readFileSync, renameSync, rmdirSync, writeFileSync } from "node:fs";

const INTERVAL = Number(process.env.PACER_GEMINI_MIN_INTERVAL_MS ?? 13000);
// PACER_DIR: in Harbor runs a host directory mounted into every trial container, so trials that run
// at the same time share one spacing (the quota is per project, not per container). Falls back to
// /tmp when the directory is missing.
const DIR = process.env.PACER_DIR && existsSync(process.env.PACER_DIR) ? process.env.PACER_DIR : "/tmp";
const SLOT = `${DIR}/gemini-pacer.slot`;
const LOCK = `${DIR}/gemini-pacer.lock`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function reserve(): Promise<number> {
  for (let i = 0; ; i++) {
    try {
      mkdirSync(LOCK);
      break;
    } catch {
      if (i > 400) {
        // A lock older than ~20 s is a crashed holder: take it over.
        try { rmdirSync(LOCK); } catch { /* raced */ }
      }
      await sleep(50);
    }
  }
  try {
    let last = 0;
    try { last = Number(readFileSync(SLOT, "utf8")) || 0; } catch { /* first request */ }
    const now = Date.now();
    const slot = Math.max(now, last + INTERVAL);
    // Write-then-rename: trial containers may run as different users, and rename only needs write
    // access to the (world-writable) directory, not to a file another user created.
    const tmp = `${SLOT}.${process.pid}.${Math.random().toString(36).slice(2)}`;
    writeFileSync(tmp, String(slot), { mode: 0o666 });
    renameSync(tmp, SLOT);
    return slot - now;
  } finally {
    try { rmdirSync(LOCK); } catch { /* already gone */ }
  }
}

export function isGeminiPayload(payload: any): boolean {
  return !!payload && typeof payload === "object" && Array.isArray(payload.contents);
}

export default function (pi: any) {
  if (!(INTERVAL > 0)) return;
  pi.on("before_provider_request", async (event: any) => {
    if (!isGeminiPayload(event?.payload)) return undefined;
    const wait = await reserve();
    if (wait > 0) await sleep(wait);
    return undefined;
  });
}
