# Implementation Plan: SDK Agent Evaluation Test

**Branch**: `feat/064-sdk-agent-eval` | **Date**: 2026-12-08 | **Spec**: [spec.md](./spec.md)

## Summary

Build an automated evaluation harness — a single TypeScript script run via `npx tsx` — that launches an OpenCode agent (model `amazon-bedrock/global.amazon.ergo-1.0`) in a fresh temporary directory. The agent reads the two SDK documentation artefacts (`AGENT_SETUP.md` and `typescript-sdk.mdx`), installs and exercises the full SDK core workflow using e2e-test credentials, and writes each call's result into an HTML page. After completing the implementation, the same agent session appends a structured critique. The harness then produces `eval-output.html` and `eval-report.md` alongside an optional diff against the previous run.

## Technical Context

**Language/Version**: TypeScript, Node 24 (same toolchain as the SDK)

**Primary Dependencies**:
- `opencode` CLI (`/opt/homebrew/bin/opencode`, already installed) — agent execution engine
- `@mission_sciences/external-sdk` (dev dependency or peer) — the artefact under test
- Node built-ins: `fs`, `path`, `child_process`, `os` — temp dir, process management, file I/O
- `gw-test-data` MCP server — e2e credential retrieval (already wired in this repo)

**Storage**: Temporary directory (OS temp) for the agent's working files; a configurable output directory for the two final artefacts.

**Testing**: The harness itself is exercised by running it end-to-end against the dev External API. An existing Vitest unit test suite covers the SDK; the harness is not unit-tested (it is itself the test).

**Target Platform**: macOS/Linux developer workstation or CI container with `opencode` installed and AWS credentials present.

**Project Type**: Testing tool / evaluation script. Lives in `eval/` at the repository root; not published as part of the SDK package.

**OpenCode CLI invocation**:
```
opencode --prompt "<task>" --auto <directory>
```
The model is set by writing `opencode.json` in the working directory before launching:
```json
{ "model": "amazon-bedrock/global.amazon.ergo-1.0" }
```

**Credential source**: `gw-test-data` MCP server → `tools["gw-test-data"].get_credentials({ role: "org_member", env: "ghostdog-dev" })`. Injected as `GW_CLIENT_ID` and `GW_CLIENT_SECRET` environment variables on the `opencode` subprocess.

**Performance Goals**: Complete within 25 minutes (FR-005 → 7 append operations + critique generation).

**Constraints**: Credentials must not appear in HTML output or be committed. Harness must handle agent timeout gracefully and still write partial output.

## Constitution Check

*GATE: Must pass before implementation begins. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| I. Worktrees For Every Change | ✅ | Working in `feat/064-sdk-agent-eval` |
| II. Documentation Placement | ✅ | Plan/artefacts in `.specify/specs/064-sdk-agent-eval/`; harness source in `eval/` at repo root |
| III. Defects Intaked | ✅ | No pre-existing defects found in touched files |
| IV. No Suppressions | ✅ | No lint/type suppressions planned |
| V. No Co-Authored-By | ✅ | Commits will omit this trailer |
| VI. Spec Kit Flow | ✅ | spec → plan → tasks → implement |
| Validation gate | ✅ | `npm run lint`, `npm run typecheck`, `npm test` — harness is TypeScript, must pass all three |
| Library category rule | ✅ | `eval/` is not exported from the package; `package.json` `files` array excludes it |

## Project Structure

### Documentation (this feature)

```text
.specify/specs/064-sdk-agent-eval/
├── plan.md              ← this file
├── research.md          ← Phase 0
├── data-model.md        ← Phase 1
├── quickstart.md        ← Phase 1
├── contracts/
│   └── eval-report.schema.json   ← Phase 1
└── tasks.md             ← /speckit.tasks (not yet)
```

### Source Code

```text
eval/
├── harness.ts           ← main entry point
├── templates/
│   ├── starter.html     ← blank integrator page
│   └── task-prompt.md   ← agent task template
└── lib/
    ├── credentials.ts   ← gw-test-data retrieval
    ├── runner.ts        ← opencode subprocess management
    ├── reporter.ts      ← eval-report.md generation + diff
    └── types.ts         ← EvalFinding, EvalReport interfaces
```

## Implementation Phases (high level)

### Phase A — Harness scaffold
Create `eval/` directory structure, TypeScript types, credential retrieval, and OpenCode subprocess launcher.

### Phase B — Agent task prompt
Write `eval/templates/task-prompt.md` and `eval/templates/starter.html`. Compose the final prompt string in `runner.ts`.

### Phase C — Output parsing and report generation
Parse the HTML output the agent writes. Extract the critique section. Generate `eval-report.md` from `EvalFinding[]`. Implement diff against previous run.

### Phase D — CLI entry point and npm script
Wire `eval/harness.ts` as a runnable `npx tsx eval/harness.ts` command. Add `"eval": "tsx eval/harness.ts"` script to `package.json`.

### Phase E — Validation and documentation
Run against dev environment end-to-end. Add quickstart instructions to `eval/README.md`.
