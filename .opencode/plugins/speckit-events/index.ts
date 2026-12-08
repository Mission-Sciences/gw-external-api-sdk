import { Plugin } from "@opencode/plugin";
import { execFileSync } from "child_process";
import * as fs from "fs";
import * as path from "path";

// DISPATCHER and INTERPRETER are resolved once per plugin instance from
// ctx.location.directory at setup time, so a session opened from a parent
// directory or a different workspace always targets the correct project.
let DISPATCHER = "";
let INTERPRETER = "";

function canImportSpecifyCli(py: string): boolean {
  // A project-local venv commonly lacks Spec Kit (installed globally or via
  // uv tool).  Probe the interpreter before selecting it so an unrelated venv
  // does not shadow the PATH fallback.
  try {
    execFileSync(py, ["-c", "import specify_cli"], {
      stdio: ["ignore", "ignore", "ignore"],
      timeout: 10000,
    });
    return true;
  } catch {
    return false;
  }
}

function resolveDispatcher(directory: string): void {
  DISPATCHER = path.join(directory, ".specify", "events.py");
  // Prefer a project-local venv interpreter that can import specify_cli,
  // then fall back to a platform-appropriate PATH interpreter (python on
  // Windows, where python3 is commonly absent; python3 on POSIX).
  const venvPy = path.join(directory, ".venv", "bin", "python");
  const venvWin = path.join(directory, ".venv", "Scripts", "python.exe");
  INTERPRETER = ((fs.existsSync(venvPy) && canImportSpecifyCli(venvPy) && venvPy) ||
    (fs.existsSync(venvWin) && canImportSpecifyCli(venvWin) && venvWin) ||
    (process.platform === "win32" ? "python" : "python3")) as string;
}

function runEvent(
  command: string,
  event: string,
  input: unknown,
  timeoutSec: number,
): string {
  if (!DISPATCHER) return "";
  try {
    // execFileSync with an argv array invokes the interpreter directly — no
    // shell — so command/event strings with metacharacters cannot break out
    // of the dispatcher argument.  The dispatcher arg is seconds; the
    // execFileSync timeout is ms with a buffer so the outer cap fires after
    // the dispatcher's inner subprocess.  stdout is captured and returned;
    // stderr stays inherited so dispatcher errors remain visible.
    return execFileSync(INTERPRETER, [DISPATCHER, command, event, String(timeoutSec)], {
      input: JSON.stringify({ input }),
      stdio: ["pipe", "pipe", "inherit"],
      encoding: "utf-8",
      timeout: (timeoutSec + 5) * 1000,
    });
  } catch (e) {
    // Propagate so only this hook is rejected, not the host process.
    throw new Error(`specify event ${command} (${event}) failed: ${(e as Error).message}`);
  }
}

export default Plugin.define({
  id: "speckit-events",
  async setup(ctx) {
    resolveDispatcher(ctx.location.directory);

    await ctx.session.hook("prompt", (event) => {
      const result = runEvent(
        "speckit.companion.on-prompt",
        "user_prompt_submit",
        { text: event.prompt.text, sessionID: event.sessionID },
        10,
      );
      if (result) {
        event.prompt.text = event.prompt.text + "\n\n" + result;
      }
    });
  },
});
