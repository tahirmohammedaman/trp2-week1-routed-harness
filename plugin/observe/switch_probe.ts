// Switch probe: a virtual model probe/switch that sends calls 0..SWITCH_AT-1 to SWITCH_FROM and every
// later call of the same turn to SWITCH_TO (provider/id each). Records each call's served model,
// stop reason and error to /run-out/switch-probe.jsonl. Used to test which cross-provider switches
// Pi 1.8.0 can make in the middle of one agent turn (one Harbor task is one turn).
import { appendFileSync } from "node:fs";

const split = (k: string) => ({ provider: k.slice(0, k.indexOf("/")), id: k.slice(k.indexOf("/") + 1) });

export default function (pi: any) {
  const from = split(process.env.SWITCH_FROM!);
  const to = split(process.env.SWITCH_TO!);
  const at = Number(process.env.SWITCH_AT ?? 2);
  pi.registerVirtualModel({
    provider: "probe", id: "switch", name: "switch probe", thinkingLevels: ["off", "low", "medium", "high"], contextWindow: 128000, maxTokens: 16000,
    route(req: any, ctx: any) {
      const n = req.messages.filter((m: any) => m.role === "assistant").length;
      const t = n < at ? from : to;
      return { model: ctx.modelRegistry.find(t.provider, t.id), thinkingLevel: "medium" };
    },
  });
  pi.on("message_end", (e: any) => {
    const m = e.message;
    if (m?.role !== "assistant") return;
    appendFileSync("/run-out/switch-probe.jsonl", JSON.stringify({ ts: new Date().toISOString(), served: `${m.provider}/${m.model}`, stop: m.stopReason, error: m.errorMessage ? String(m.errorMessage).slice(0, 400) : null, usage: m.usage, durationMs: m.durationMs, tool_calls: (m.content ?? []).filter((b: any) => b.type === "toolCall").length }) + "\n");
  });
}
