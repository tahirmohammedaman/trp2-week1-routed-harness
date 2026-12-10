// Decision records and the evidence they rest on. Pure functions, unit-tested.
//
// Two lessons from our own Pi 1.8.0 runs on 2026-12-09 (runs/observations/):
//  - A documented cache is not an observed cache. Groq gpt-oss-20b reported no cached-token
//    field at all on identical prefixes, and Gemini 3.8 Flash reported 0 cached tokens after a
//    switch-back and after a 300 s idle. So "warm" needs evidence from the provider's own usage.
//  - Pi emits one assistant message_end per attempt: a 503 attempt (all-zero usage) and then
//    the auto-retried attempt. Usage from a failed attempt must never feed the estimator.
import { createHash } from "node:crypto";

export type CacheEvidence = "reported" | "unconfirmed" | "never";

export interface ModelCacheStats {
  /** successful calls on this model in this session */
  calls: number;
  /** of those, calls whose prompt was long enough to be cacheable */
  eligible: number;
  /** calls where the provider reported cached input > 0 */
  hits: number;
  /** cached input reported on the last successful call */
  lastCached: number;
  /** ms epoch of the last successful call */
  lastAt: number | null;
}

export type CacheLedger = Record<string, ModelCacheStats>;

export interface CallUsage {
  input?: number;       // Pi: uncached input
  cacheRead?: number;
  cacheWrite?: number;
  output?: number;
  cost?: { total?: number };
}

/** Fold one successful call into the ledger. Failed attempts are not passed here. */
export function recordCall(ledger: CacheLedger, model: string, u: CallUsage, minPrefix: number | null, at: number): void {
  const s = (ledger[model] ??= { calls: 0, eligible: 0, hits: 0, lastCached: 0, lastAt: null });
  const prompt = (u.input ?? 0) + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0);
  s.calls += 1;
  if (minPrefix == null || prompt >= minPrefix) s.eligible += 1;
  s.lastCached = u.cacheRead ?? 0;
  if (s.lastCached > 0) s.hits += 1;
  s.lastAt = at;
}

/**
 * What the provider has shown us about caching on this model in this session.
 *  reported     the last call on this model read from cache
 *  never        at least two cacheable calls and not one cache hit: treat as not caching
 *  unconfirmed  anything else (first call, or hits earlier but not on the last call)
 */
export function cacheEvidence(ledger: CacheLedger, model: string): CacheEvidence {
  const s = ledger[model];
  if (!s) return "unconfirmed";
  if (s.lastCached > 0) return "reported";
  if (s.eligible >= 2 && s.hits === 0) return "never";
  return "unconfirmed";
}

/** A provider's own cached-token count from a raw stream event, under its own field name. */
export function rawCachedFrom(data: any): { n: number; field: string } | null {
  const u = data?.usage ?? data?.x_groq?.usage;
  if (u?.prompt_tokens_details?.cached_tokens != null) return { n: u.prompt_tokens_details.cached_tokens, field: "usage.prompt_tokens_details.cached_tokens" };
  if (u?.input_tokens_details?.cached_tokens != null) return { n: u.input_tokens_details.cached_tokens, field: "usage.input_tokens_details.cached_tokens" };
  if (u?.cache_read_input_tokens != null) return { n: u.cache_read_input_tokens, field: "usage.cache_read_input_tokens" };
  const g = data?.usageMetadata;
  if (g?.cachedContentTokenCount != null) return { n: g.cachedContentTokenCount, field: "usageMetadata.cachedContentTokenCount" };
  return null;
}

/** True if a raw stream event carries a usage block at all (to tell "no cached field" from "no usage seen"). */
export function hasUsageBlock(data: any): boolean {
  return data?.usage != null || data?.x_groq?.usage != null || data?.usageMetadata != null;
}

const sha12 = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 12);

export interface PayloadSummary {
  bytes: number;
  /** hash of the system prompt as sent: changes here break every provider's prefix cache */
  system_sha: string | null;
  /** number of conversation messages sent */
  messages: number;
  /** hash of every message except the last: unchanged history means the cacheable prefix is intact */
  history_sha: string | null;
  /** thinking / reasoning content present in the history as sent */
  has_thinking: boolean;
}

/** Summarise a provider request payload without storing its text. Works for Gemini and OpenAI-style bodies. */
export function payloadSummary(payload: any): PayloadSummary {
  const json = JSON.stringify(payload ?? null);
  const system =
    payload?.systemInstruction ?? payload?.config?.systemInstruction ?? payload?.system ??
    (Array.isArray(payload?.messages) ? payload.messages.filter((m: any) => m?.role === "system" || m?.role === "developer") : undefined);
  const msgs: any[] = Array.isArray(payload?.contents) ? payload.contents
    : Array.isArray(payload?.messages) ? payload.messages.filter((m: any) => m?.role !== "system" && m?.role !== "developer")
    : Array.isArray(payload?.input) ? payload.input : [];
  const history = msgs.slice(0, -1);
  return {
    bytes: json.length,
    system_sha: system === undefined ? null : sha12(JSON.stringify(system)),
    messages: msgs.length,
    history_sha: history.length ? sha12(JSON.stringify(history)) : null,
    has_thinking: /"(thought|thoughtSignature|thinking|reasoning|reasoning_content)"\s*:/.test(JSON.stringify(history)),
  };
}
