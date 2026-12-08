# Research: SDK Agent Evaluation Test

**Feature**: 064-sdk-agent-eval
**Date**: 2026-12-08

## OpenCode CLI — programmatic invocation

**Decision**: Use `opencode --prompt "$TASK" --auto "$WORKDIR"` as the subprocess command. Write `opencode.json` to `$WORKDIR` before launch to fix the model.

**Rationale**: The OpenCode CLI `--prompt` flag sends a one-shot prompt to the agent. `--auto` suppresses interactive permission prompts, which is required for unattended harness runs. The `opencode.json` config in the working directory is the lightest way to set the model without touching the user's global config. The binary is at `/opt/homebrew/bin/opencode` and already authenticated.

**Model ID**: `amazon-bedrock/global.amazon.ergo-1.0` (confirmed via `opencode models` search — this is the "Ergo 1.0 (Global)" variant with a lower per-token price than the US variant).

**Working directory strategy**: The harness creates a fresh `os.mkdtempSync()` directory for each run. This ensures the agent has no memory of prior runs, models only the actual integrator-starting-from-zero experience, and can be safely discarded on completion.

**Timeout**: `child_process.spawn` with a `setTimeout` kill signal after the configured timeout (default 20 min). The harness captures stdout/stderr; if killed early it still attempts to write partial output.

**Alternatives considered**:
- OpenCode ACP (Agent Client Protocol) server — more powerful but adds HTTP overhead and requires the ACP server to be running. The simple `--prompt` flag is sufficient for a linear single-session task.
- `workflow_dispatch` via GitHub Actions — rejected; harness is for local/CI use, not a CI-only artefact.

---

## Credential retrieval — gw-test-data pattern

**Decision**: Call `tools["gw-test-data"].get_credentials({ role: "org_member", env: "ghostdog-dev" })` via the gw-test-data MCP server in a small inline execute block before spawning the agent, then inject `GW_CLIENT_ID` and `GW_CLIENT_SECRET` as `env` overrides on the subprocess.

**Rationale**: The gw-test-data MCP server is the canonical credential source for all integration tests in this project (see `tests/integration/sdk.integration.test.ts`). It already has an `org_member` role configured for `ghostdog-dev` with token balance. No manual SSM calls are needed.

**Security**: The harness passes credentials only via `child_process.spawn`'s `env` option. It never writes them to disk, HTML output, or the task prompt. The agent is explicitly instructed in the prompt to read credentials from environment variables.

**Alternatives considered**:
- AWS SSM `aws ssm get-parameter` — works but adds an AWS CLI dependency and is slower than the MCP call. gw-test-data is already the preferred pattern.
- Hardcoded `.env` file — explicitly rejected; credentials must not be committed.

---

## Agent task prompt design

**Decision**: Write the task prompt as a Markdown template (`eval/templates/task-prompt.md`) with two string interpolation points: `{{SDK_DOCS_PATH}}` (absolute path to `AGENT_SETUP.md`) and `{{OUTPUT_HTML_PATH}}` (path to `eval-output.html` in the temp dir).

**Prompt structure**:
1. Context: "You are an external integrator who has just received access to the General Wisdom External API SDK."
2. Permitted sources: "Your only permitted information sources are the two files listed below. Do not use web search, model memory, or any other source."
3. Task list: exact sequence of operations to perform (install → balance → identify → directions → sources.search → submit → wait → profiles).
4. Output requirement: append a `<section id="op-{name}">` block to `index.html` after each operation completes.
5. Critique requirement: after completing the implementation, append a `<section id="critique">` with a structured evaluation of each of the six FR-006 dimensions.
6. Credentials: "Read `GW_CLIENT_ID` and `GW_CLIENT_SECRET` from environment variables. Do not log or expose them."

**Rationale**: The prompt must be explicit about forbidden sources (no web search) or the agent will supplement the docs with general knowledge, invalidating the measurement. The step-by-step list prevents the agent from skipping operations.

**Alternatives considered**:
- Placing the task prompt in `AGENTS.md` in the working directory — cleaner for some agents, but the OpenCode `--prompt` flag takes precedence and is more reliable for one-shot runs.

---

## HTML output format

**Decision**: Each SDK operation appends a `<section>` element with a consistent structure:
```html
<section id="op-{name}" class="sdk-call">
  <h2>{Operation Name}</h2>
  <pre class="request">{sanitised parameters}</pre>
  <pre class="response">{response summary or error}</pre>
  <p class="status">{success | error}: {short note}</p>
</section>
```
The critique section uses the same wrapper with `id="critique"`.

**Rationale**: A predictable section structure allows the harness's reporter to extract content by `id` without fragile regex. The agent is instructed on the exact format in the task prompt.

**Credential sanitisation**: The agent is instructed to never output `GW_CLIENT_ID` or `GW_CLIENT_SECRET` values. Tokens (Bearer tokens) are replaced with `[REDACTED]` in the request section.

---

## eval-report.md structure

**Decision**: Machine-readable Markdown table, one row per finding:

```markdown
| # | Dimension | Rating (1-5) | Severity | Artefact Reference | Finding | Recommended Change |
|---|-----------|--------------|----------|-------------------|---------|-------------------|
| 1 | Documentation clarity | 3 | medium | AGENT_SETUP.md §Notes | ... | ... |
```

Followed by a "Comparison with previous run" section (if `eval-report-previous.md` exists) showing rating deltas per dimension.

**Rationale**: A table structure allows diff generation by dimension key and enables trivial conversion to Jira issue descriptions.

**Alternatives considered**:
- JSON output — better for machine consumption but harder for a human reviewer to read directly in the PR.
- Free-form prose — rejected; not actionable.
