import { spawnSync } from "node:child_process";

import { runtimeCommand } from "./local-runtime.mjs";

const CALL_TIMEOUT_MS = 60_000;

const runClaude = (args, { cwd, timeout = CALL_TIMEOUT_MS } = {}) => {
  const env = { ...process.env, NO_COLOR: "1" };
  const [command, ...prefix] = runtimeCommand("claude-cloud", { env, platform: process.platform });
  return spawnSync(command, [...prefix, ...args], {
    cwd,
    encoding: "utf8",
    timeout,
    env,
    shell: false,
  });
};

const sessionUrlsFrom = (output) => [...new Set(
  output?.match(/https:\/\/[^\s/?#]+\/code\/(?:session|cse)_[\w-]+/g) ?? [],
)];

/** Submit exactly one independent Claude Cloud role session. */
export const dispatchClaudeCloud = async (
  { cwd, prompt },
  { run = runClaude } = {},
) => {
  const submission = run(["--cloud", prompt], { cwd });
  const output = `${submission.stdout ?? ""}\n${submission.stderr ?? ""}`;
  const sessionUrls = sessionUrlsFrom(output);
  const sessionUrl = sessionUrls.length === 1 ? sessionUrls[0] : null;
  if (submission.status === 0 && sessionUrl) return { sessionUrl, status: "submitted" };
  if (submission.error?.code === "ENOENT") throw new Error("Claude CLI was not found on PATH");
  throw new Error(
    "Claude Cloud submission could not be confirmed. Check https://claude.ai/code before submitting again.",
  );
};
