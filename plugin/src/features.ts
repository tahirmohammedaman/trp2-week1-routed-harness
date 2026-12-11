// Session features, read from the conversation Pi is about to send (ModelRouteRequest.messages).
// Pure: no I/O, no clock. Every routing engine sees the same features, so engines can be swapped
// without touching the policy, and replay.py can rebuild them from a saved session file.
//
// Pi 1.8.0 message shapes used here (pi-ai types):
//   user        { role: "user", content: string | Block[] }
//   assistant   { role: "assistant", content: Block[] incl. {type:"toolCall", id, name, arguments},
//                 usage: {input, cacheRead, cacheWrite, output, ...}, provider, model, stopReason }
//   toolResult  { role: "toolResult", toolCallId, toolName, content: Block[], isError }

export interface SessionFeatures {
  /** The task as the user wrote it (first user message). */
  taskText: string;
  /** File paths named in the task text or touched by edit/write tool calls. */
  paths: string[];
  /** Assistant responses so far in this session (the index of the call being routed). */
  callIndex: number;
  /** Failed shell commands among the last 3 shell commands. */
  failedCommandsRecent: number;
  /** The latest shell command that looked like a test run failed. */
  failingTests: boolean;
  /** Edits (edit/write calls) to the most-edited single file. */
  maxEditsOneFile: number;
  /** Assistant responses since the last successful edit or write (or since the start). */
  callsSinceProgress: number;
  /** Prompt tokens of the latest successful response: input + cache read + cache write. */
  contextTokens: number;
  /** Names of the step-up signals that are active now (see stepUpSignals). */
  activeSignals: string[];
  /** The tool results since the last assistant response were all from successful edits/reads. */
  lastToolOk: boolean;
  /**
   * provider/model of every response that made tool calls since the last user message (the current
   * turn). Gemini 3 rejects a turn whose tool calls lack its own thought signatures (observed
   * 2026-12-11, runs/observations/20261211T154831Z-midturn-switch-probe), so the router needs this.
   */
  turnToolCallModels: string[];
  /** Successful edit/write tool results so far. */
  successfulEdits: number;
}

export interface SignalThresholds {
  failed_commands: number;     // failed shell commands among the last 3 to count as a signal
  same_file_edits: number;     // edits to one file to count as a signal
  calls_without_progress: number;
}

const TEST_CMD = /\b(pytest|py\.test|tox|nox|unittest|manage\.py test|npm (run )?test|yarn test|pnpm test|go test|cargo test|make (test|check)|bun test|vitest|jest)\b/;
const TEST_FAIL = /\b\d+ (failed|errors?)\b|\bFAILED\b|\bERROR\b|Traceback \(most recent call last\)|AssertionError/;
const EDIT_TOOLS = new Set(["edit", "write", "multi_edit", "apply_patch"]);
const SHELL_TOOLS = new Set(["bash", "shell", "powershell"]);

export function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((b: any) => (b?.type === "text" ? String(b.text ?? "") : "")).join("\n");
}

const PATH_RE = /(?:^|[\s`'"(])((?:[\w.-]+\/)+[\w.-]+\.\w{1,6}|(?:[\w.-]+\/){1,}[\w.-]*)/g;

export function pathsIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(PATH_RE)) {
    const p = m[1].replace(/[.,:;)]+$/, "");
    if (p.length > 2 && !p.startsWith("http") && !p.includes("//")) out.add(p);
  }
  return [...out];
}

export function extractFeatures(messages: readonly any[], t: SignalThresholds): SessionFeatures {
  const firstUser = messages.find((m) => m?.role === "user");
  const taskText = textOf(firstUser?.content);
  const paths = new Set(pathsIn(taskText));

  // toolCall id -> {name, args}
  const calls = new Map<string, { name: string; args: any }>();
  const editsPerFile = new Map<string, number>();
  const shell: { failed: boolean; test: boolean; testFailed: boolean }[] = [];
  let callIndex = 0;
  let callsSinceProgress = 0;
  let contextTokens = 0;
  let lastToolOk = true;
  let turnToolCallModels = new Set<string>();
  let successfulEdits = 0;

  for (const m of messages) {
    if (m?.role === "user") turnToolCallModels = new Set();
    if (m?.role === "assistant") {
      callIndex += 1;
      callsSinceProgress += 1;
      lastToolOk = true;
      if (m.stopReason !== "error" && m.stopReason !== "aborted" && m.usage) {
        const u = m.usage;
        contextTokens = (u.input ?? 0) + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0);
      }
      for (const b of Array.isArray(m.content) ? m.content : []) {
        if (b?.type === "toolCall") {
          calls.set(String(b.id), { name: String(b.name), args: b.arguments ?? {} });
          if (m.provider && m.model) turnToolCallModels.add(`${m.provider}/${m.model}`);
        }
      }
    } else if (m?.role === "toolResult") {
      const call = calls.get(String(m.toolCallId));
      const name = String(m.toolName ?? call?.name ?? "");
      const ok = !m.isError;
      if (!ok) lastToolOk = false;
      if (EDIT_TOOLS.has(name)) {
        const p = String(call?.args?.path ?? call?.args?.file_path ?? "");
        if (p) {
          paths.add(p);
          editsPerFile.set(p, (editsPerFile.get(p) ?? 0) + 1);
        }
        if (ok) {
          callsSinceProgress = 0;
          successfulEdits += 1;
        }
      } else if (SHELL_TOOLS.has(name)) {
        const cmd = String(call?.args?.command ?? "");
        const out = textOf(m.content);
        const test = TEST_CMD.test(cmd);
        shell.push({ failed: !ok, test, testFailed: test && (!ok || TEST_FAIL.test(out)) });
      }
    }
  }

  const failedCommandsRecent = shell.slice(-3).filter((s) => s.failed).length;
  const lastTest = [...shell].reverse().find((s) => s.test);
  const failingTests = !!lastTest?.testFailed;
  const maxEditsOneFile = Math.max(0, ...editsPerFile.values());

  const activeSignals = stepUpSignals({ failedCommandsRecent, failingTests, maxEditsOneFile, callsSinceProgress }, t);
  return {
    taskText,
    paths: [...paths],
    callIndex,
    failedCommandsRecent,
    failingTests,
    maxEditsOneFile,
    callsSinceProgress,
    contextTokens,
    activeSignals,
    lastToolOk,
    turnToolCallModels: [...turnToolCallModels],
    successfulEdits,
  };
}

/** The step-up signals named in POLICY.md. Two or more active => step up. */
export function stepUpSignals(
  f: Pick<SessionFeatures, "failedCommandsRecent" | "failingTests" | "maxEditsOneFile" | "callsSinceProgress">,
  t: SignalThresholds,
): string[] {
  const s: string[] = [];
  if (f.failedCommandsRecent >= t.failed_commands) s.push("failed_commands");
  if (f.failingTests) s.push("failing_tests");
  if (f.maxEditsOneFile >= t.same_file_edits) s.push("same_file_edited");
  if (f.callsSinceProgress >= t.calls_without_progress) s.push("no_progress");
  return s;
}
