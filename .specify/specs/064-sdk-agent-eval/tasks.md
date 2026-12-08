---
title: "Tasks: 064 SDK Agent Evaluation Test"
status: draft
type: tasks
domain: platform
---

# Tasks: SDK Agent Evaluation Test

**Input**: Design documents from `.specify/specs/064-sdk-agent-eval/`

**Prerequisites**: plan.md ✅ spec.md ✅ research.md ✅ data-model.md ✅ contracts/ ✅ quickstart.md ✅

**Tests**: Not requested in spec — no test tasks generated.

**Organization**: Tasks map to two P1 user stories and five implementation phases (A–E from plan.md).

---

## Phase 1: Setup

**Purpose**: Create the `eval/` directory tree, wire the npm script, and exclude the harness from the published package.

- [X] T001 Create `eval/lib/`, `eval/templates/` directory structure under repository root per plan.md §Project Structure
- [X] T002 Add `"eval": "tsx eval/harness.ts"` to `package.json` scripts section
- [X] T003 Add `"!eval"` and `"!.specify"` exclusion entries to `package.json` `files` array so the harness is not shipped with the published SDK

**Checkpoint**: `npm run eval -- --help` resolves `eval/harness.ts` without import errors (file can be empty placeholder).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Types and utilities that every other file imports. Must be complete before any user-story work begins.

- [X] T004 Implement `eval/lib/types.ts` with all types from data-model.md:
  - `EvalDimension` enum: `documentation_clarity | example_accuracy | error_message_quality | auth_flow | timeout_guidance | overall_ease_of_use`
  - `EvalFinding` interface: fields `index` (number, 1-based), `dimension` (EvalDimension), `rating` (1|2|3|4|5), `severity` ('high'|'medium'|'low'), `artefactRef` (string), `finding` (string), `recommendedChange` (string)
  - `SdkCallRecord` interface: fields `operationId` (string), `operationName` (string), `sanitisedParams` (string), `responseSummary` (string), `status` ('success'|'error'), optional `note` (string)
  - `EvalReport` interface: fields `runId` (UUID string), `timestamp` (ISO-8601 string), `sdkVersion` (string), `modelId` (string), `durationMs` (number), `agentCompleted` (boolean), `sdkCalls` (SdkCallRecord[]), `findings` (EvalFinding[]), optional `previousRunId` (string|null)
  - `DimensionDelta` interface: fields `dimension` (EvalDimension), `previousRating` (number), `currentRating` (number), `delta` (number)
- [X] T005 [P] Implement `eval/lib/credentials.ts` — retrieves e2e-test credentials from `gw-test-data` MCP server:
  - Export `async function getE2eCredentials(): Promise<{ clientId: string; clientSecret: string }>` 
  - Calls `tools["gw-test-data"].get_credentials({ role: "org_member", env: "ghostdog-dev" })` via execute block
  - Throws a descriptive error if credentials are missing or the MCP call fails
  - Never logs credential values; replaces them with `[REDACTED]` in any error messages
- [X] T006 [P] Create `eval/templates/starter.html` — the blank integrator starting page (FR-001):
  - Valid HTML5 boilerplate with `<title>GW External API SDK Integration</title>`
  - Empty `<body>` containing only `<!-- SDK OUTPUT GOES HERE -->`
  - No styles, no scripts, no SDK references — represents a fresh integrator project
- [X] T007 [P] Create `eval/templates/task-prompt.md` — the agent task template (FR-002):
  - Section 1 — Context: "You are an external integrator who has just received access to the General Wisdom External API SDK. This is a fresh project with no SDK installed yet."
  - Section 2 — Permitted sources only: "Your ONLY permitted information sources are the two files listed below. Do NOT use web search, model memory, prior knowledge, or any other source." List `{{SDK_DOCS_PATH}}/AGENT_SETUP.md` and `{{SDK_DOCS_PATH}}/docs/getting-started/typescript-sdk.mdx`
  - Section 3 — Step-by-step task list covering all 7 operations from FR-005: install SDK, `gw.balance()`, `gw.subjects.identify()`, `gw.directions.forSubject()`, `gw.sources.search()`, `query.submit()` + `query.wait()`, `result.profiles()`
  - Section 4 — HTML output requirement: "After EACH operation completes, append a `<section id=\"op-{name}\" class=\"sdk-call\">` block to `{{OUTPUT_HTML_PATH}}` containing: `<h2>` with the method name, `<pre class=\"request\">` with sanitised params (replace credential values with [REDACTED]), `<pre class=\"response\">` with the response summary, `<p class=\"status\">` with success or error status."
  - Section 5 — Critique requirement (FR-006): "After ALL 7 operations are complete, append `<section id=\"critique\">` to the same HTML file. Rate each of the 6 dimensions from 1 (very poor) to 5 (excellent): documentation_clarity, example_accuracy, error_message_quality, auth_flow, timeout_guidance, overall_ease_of_use. For each: include the rating, severity (high/medium/low), the specific artefact reference (file and section), your finding, and a concrete recommended change. Be stern and direct — do not soften criticism."
  - Section 6 — Credentials: "Read `GW_CLIENT_ID` and `GW_CLIENT_SECRET` from environment variables. Never log or expose their values in the HTML output."

**Checkpoint**: All four files compile/validate cleanly (`npm run typecheck`). Template files exist and have the correct structure.

---

## Phase 3: User Story 1 — End-to-End Harness Run (Priority: P1) 🎯 MVP

**Goal**: A developer runs `npm run eval` and receives `eval-output.html` with all 7 SDK-call sections and the critique, generated by an OpenCode agent using only the published docs.

**Independent Test**: Run `npm run eval -- --dry-run`. Verify the composed task prompt references both doc files and the HTML output path. Then run `npm run eval` against the dev environment; within 25 minutes `eval-output/eval-output.html` exists and contains `<section id="op-balance">`, `<section id="op-identify">`, ..., `<section id="critique">`.

### Implementation

- [X] T008 [US1] Implement `eval/lib/runner.ts` — OpenCode subprocess management (FR-004):
  - Export `interface RunnerOptions { sdkDocsPath: string; outputHtmlPath: string; workDir: string; timeoutMs: number; env: Record<string, string>; }`
  - Export `async function runAgent(options: RunnerOptions): Promise<{ completed: boolean; durationMs: number }>`:
    1. Write `{"model":"amazon-bedrock/global.amazon.ergo-1.0"}` to `path.join(workDir, 'opencode.json')`
    2. Copy `eval/templates/starter.html` to `path.join(workDir, 'index.html')`
    3. Compose the task prompt by reading `eval/templates/task-prompt.md` and replacing `{{SDK_DOCS_PATH}}` with `options.sdkDocsPath` and `{{OUTPUT_HTML_PATH}}` with `options.outputHtmlPath`
    4. Spawn `opencode --prompt "<composed-prompt>" --auto <workDir>` using `child_process.spawn` with `options.env` merged into `process.env`
    5. Capture stdout/stderr to `workDir/agent.log`
    6. After `options.timeoutMs`, if still running: `childProcess.kill('SIGTERM')`, return `{ completed: false, durationMs: options.timeoutMs }`
    7. On natural exit: return `{ completed: true, durationMs: Date.now() - startTime }`
- [X] T009 [US1] Implement `eval/harness.ts` — main orchestrator entry point (FR-003, FR-004, FR-007):
  - Parse CLI args: `--output <dir>` (default `./eval-output`), `--timeout <seconds>` (default `1200`), `--dry-run`
  - On `--dry-run`: resolve paths, compose prompt, print it to stdout, exit 0
  - On real run:
    1. `mkdirSync(outputDir, { recursive: true })`
    2. Call `getE2eCredentials()` from `credentials.ts` — inject as `GW_CLIENT_ID` / `GW_CLIENT_SECRET`
    3. `mkdtempSync(path.join(os.tmpdir(), 'gw-eval-'))` → `workDir`
    4. Resolve `sdkDocsPath` to the absolute path of the repository root (where `AGENT_SETUP.md` and `docs/` live)
    5. Set `outputHtmlPath` = `path.join(workDir, 'index.html')`
    6. Call `runAgent({ sdkDocsPath, outputHtmlPath, workDir, timeoutMs, env })`
    7. Copy `workDir/index.html` → `path.join(outputDir, 'eval-output.html')` (even if partial)
    8. Print path to `eval-output.html` and whether agent completed
    9. Clean up `workDir` on success (keep on failure for debugging)

**Checkpoint**: `npm run eval` runs to completion (or timeout). `eval-output/eval-output.html` exists and is non-empty. `GW_CLIENT_ID` and `GW_CLIENT_SECRET` values do not appear in the file.

---

## Phase 4: User Story 2 — Actionable Critique Report (Priority: P1)

**Goal**: After a run, `eval-output/eval-report.md` exists with a findings table (6 rows, one per dimension), each citing a specific artefact reference and a concrete recommended change. Consecutive runs produce a delta section.

**Independent Test**: After a successful harness run, open `eval-report.md`. Confirm: 6 rows in the findings table, each row has all 6 columns populated, `artefactRef` names a real file/section, and `recommendedChange` is a concrete action (not vague). On a second run, confirm a "Comparison with previous run" section appears.

### Implementation

- [X] T010 [US2] Implement HTML section parsing in `eval/lib/reporter.ts`:
  - Export `function parseSdkCalls(html: string): SdkCallRecord[]` — uses regex or lightweight DOM parsing to extract all `<section id="op-*">` elements; maps `id`, `<h2>` text, `<pre class="request">`, `<pre class="response">`, `<p class="status">` into `SdkCallRecord`
  - Export `function parseFindings(html: string): EvalFinding[]` — extracts `<section id="critique">` content; parses the 6 expected dimension blocks into `EvalFinding[]`; assigns `index` sequentially; derives `severity` from rating (1–2 → high, 3 → medium, 4–5 → low)
  - Both functions return an empty array (not throw) when sections are absent, so partial output is handled gracefully
- [X] T011 [US2] Implement `eval-report.md` writing in `eval/lib/reporter.ts` (FR-007):
  - Export `async function writeReport(report: EvalReport, outputDir: string): Promise<void>`:
    1. If `path.join(outputDir, 'eval-report.md')` exists, rename it to `eval-report-previous.md`
    2. Build the findings table with columns: `# | Dimension | Rating (1-5) | Severity | Artefact Reference | Finding | Recommended Change`
    3. Build a summary header block: runId, timestamp, SDK version, model ID, duration, agent completed flag
    4. Write the complete `eval-report.md`
- [X] T012 [US2] Implement previous-run comparison in `eval/lib/reporter.ts` (FR-008):
  - Export `function computeDeltas(current: EvalFinding[], previousMarkdown: string): DimensionDelta[]` — parses the previous `eval-report.md` findings table to extract prior ratings; computes `delta = currentRating - previousRating` per dimension
  - If `eval-report-previous.md` exists, call `computeDeltas`, append a "## Comparison with previous run" section to `eval-report.md` with a delta table (columns: Dimension, Previous, Current, Delta with ↑/↓/→ arrows)
- [X] T013 [US2] Wire reporter into `eval/harness.ts`:
  - After copying `eval-output.html`, call `parseSdkCalls` and `parseFindings` on its content
  - Build an `EvalReport` object (using `crypto.randomUUID()` for `runId`, `package.json` version for `sdkVersion`, runner's `durationMs` and `agentCompleted`)
  - Call `writeReport(report, outputDir)`
  - Print path to `eval-report.md` on completion

**Checkpoint**: After a full run, `eval-report.md` has exactly 6 data rows. After a second run, `eval-report.md` has the "Comparison" section and `eval-report-previous.md` exists.

---

## Phase 5: Polish & Cross-Cutting Concerns

**Purpose**: TypeScript hygiene, security verification, documentation, and quickstart validation.

- [X] T014 [P] Create `eval/README.md` — brief usage guide linking to `.specify/specs/064-sdk-agent-eval/quickstart.md` for full validation instructions
- [X] T015 [P] Run `npm run typecheck` from repository root; fix all TypeScript errors introduced in `eval/` (zero errors required by constitution §Validation gate)
- [X] T016 [P] Run `npm run lint` from repository root; fix all lint errors in `eval/` (zero warnings required)
- [X] T017 Verify credential safety: add a post-run assertion in `eval/harness.ts` that reads `eval-output.html` and `eval-report.md` and throws if `process.env.GW_CLIENT_ID` or `process.env.GW_CLIENT_SECRET` values appear verbatim in either file
- [X] T018 Run the full quickstart.md validation against dev environment end-to-end: confirm all 7 HTML sections present, eval-report.md passes all checklist items from quickstart.md

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Phase 1 completion — BLOCKS all user story work
- **US1 — Phase 3**: Depends on Phase 2 completion (needs `types.ts`, `credentials.ts`, templates)
- **US2 — Phase 4**: Depends on Phase 3 completion (needs `runner.ts` output to parse)
- **Polish (Phase 5)**: Depends on Phases 3 and 4

### Within Phase 2 (parallel opportunities)

- T005, T006, T007 can all start once T004 (`types.ts`) is complete — they are independent files

### Within Phase 3

- T008 (`runner.ts`) must complete before T009 (`harness.ts`) is wired up

### Within Phase 4

- T010 (parsing) must complete before T011 (writing) and T012 (deltas)
- T013 (wiring) depends on T010, T011, T012

### Within Phase 5

- T015, T016, T017 can run in parallel after all implementation is complete
- T018 (end-to-end run) is the final gate — must be last

---

## Parallel Opportunities

### Phase 2 (once T004 completes)

```text
T005 credentials.ts
T006 starter.html       ← all three in parallel
T007 task-prompt.md
```

### Phase 5 (once Phase 4 completes)

```text
T014 eval/README.md
T015 npm run typecheck  ← all three in parallel
T016 npm run lint
```

---

## Implementation Strategy

### MVP Scope (US1 only — Phases 1–3)

1. Complete Phase 1 (setup) and Phase 2 (foundational)
2. Complete Phase 3 (US1 harness end-to-end)
3. **STOP and validate**: Run `npm run eval`, confirm `eval-output.html` has all 7 sections
4. US2 (report generation) adds the actionable critique layer on top of a working harness

### Incremental Delivery

1. **Foundation** → Phase 1 + 2 → directory structure and types compile cleanly
2. **US1** → Phase 3 → harness runs the agent and writes the HTML
3. **US2** → Phase 4 → harness also writes `eval-report.md` with 6 findings and deltas
4. **Polish** → Phase 5 → gate passes, evaluation artefact is complete

---

## Notes

- `eval/` is excluded from the published npm package (T003). It is not part of the SDK surface.
- The agent task prompt must NOT mention the SDK version or any implementation detail — only the two documentation files. This keeps the evaluation honest.
- If the agent times out, `eval-output.html` may be partially written. The harness copies whatever exists; `parseSdkCalls` / `parseFindings` return empty arrays for absent sections rather than throwing.
- The `opencode.json` written to the temp workdir is scoped only to that run and is deleted with the temp directory on success.
- No new Pact consumer contracts are added — this harness tests documentation and UX, not API contracts.
