// One Jev classify call through Pi 1.8.0's model registry, at session start. Writes the answer,
// stop reason and usage (no keys, no headers) to /run-out/jev-probe.json. Used to check that the
// Cloudflare Workers AI token works and to see what one Jev call reports.
import { writeFileSync } from "node:fs";

export default function (pi: any) {
  pi.on("session_start", async (_e: any, ctx: any) => {
    const out: any = { ts: new Date().toISOString() };
    const t0 = Date.now();
    try {
      const jev = ctx.modelRegistry.findOfType("classifier", "cloudflare-workers-ai", process.env.ROUTE_JEV_MODEL ?? "typesafe/jev");
      out.found = !!jev;
      if (jev) {
        const r = await ctx.modelRegistry.classify(jev, {
          state: { task: "Fix the failing test in tests/test_gateway.py: ConnectTimeout is not raised when ProxyJump is used", session: { calls_so_far: 12, failed_commands_in_last_3: 2, latest_test_run_failed: true } },
          questions: { tier: { type: "choice", instructions: "Which model tier should make the coding agent's next call?", criteria: { cheap: "Routine next step", strong: "Demanding next step: debugging failures or repeated attempts without progress" } } },
        });
        out.stopReason = r.stopReason; out.errorMessage = r.errorMessage ? String(r.errorMessage).slice(0, 300) : null;
        out.answers = r.answers; out.usage = r.usage;
      }
    } catch (e) { out.error = String(e).slice(0, 300); }
    out.ms = Date.now() - t0;
    writeFileSync("/run-out/jev-probe.json", JSON.stringify({ model: process.env.ROUTE_JEV_MODEL ?? "typesafe/jev", ...out }, null, 2));
  });
}
