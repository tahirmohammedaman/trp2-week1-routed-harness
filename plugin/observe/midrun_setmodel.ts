// Requirement 9 test: does pi.setModel() called DURING an agent run take effect at the next LLM call?
// At the first turn_end (after the first response's tool calls ran) this calls pi.setModel(SWITCH_TO).
// Records every turn_end, model_select and assistant message_end to /run-out/midrun.jsonl.
import { appendFileSync } from "node:fs";

const log = (r: any) => appendFileSync("/run-out/midrun.jsonl", JSON.stringify({ ts: new Date().toISOString(), ...r }) + "\n");

export default function (pi: any) {
  const to = process.env.SWITCH_TO!;
  const i = to.indexOf("/");
  let switched = false;
  pi.on("turn_end", async (_e: any, ctx: any) => {
    log({ event: "turn_end", model_now: `${ctx.model?.provider}/${ctx.model?.id}` });
    if (switched) return;
    switched = true;
    const m = ctx.modelRegistry.find(to.slice(0, i), to.slice(i + 1));
    const ok = await pi.setModel(m);
    log({ event: "setModel_called", to, ok, model_now: `${ctx.model?.provider}/${ctx.model?.id}` });
  });
  pi.on("model_select", (e: any) => log({ event: "model_select", from: `${e.previousModel?.provider}/${e.previousModel?.id}`, to: `${e.model?.provider}/${e.model?.id}`, source: e.source }));
  pi.on("message_end", (e: any) => {
    const m = e.message;
    if (m?.role === "assistant") log({ event: "assistant", served: `${m.provider}/${m.model}`, stop: m.stopReason, error: m.errorMessage ? String(m.errorMessage).slice(0, 200) : null, tool_calls: (m.content ?? []).filter((b: any) => b.type === "toolCall").length });
  });
}
