# Quickstart: SDK Agent Evaluation Harness

**Feature**: 064-sdk-agent-eval
**Date**: 2026-12-08

This document describes how to run and validate the SDK agent evaluation harness end-to-end.

## Prerequisites

| Requirement | Check |
|-------------|-------|
| Node 24+ | `node --version` → `v24.x.x` |
| OpenCode CLI installed | `opencode --version` → prints a version |
| OpenCode authenticated | An active OpenCode session exists (run `opencode` once to verify) |
| AWS credentials present | `aws sts get-caller-identity --profile gw` succeeds |
| gw-test-data MCP server wired | Present in the active OpenCode session's MCP config |
| Token balance > 100 | Running `gw.balance()` against dev returns `available > 100` |

## Installation

```bash
# From the repository root (gw-external-api-sdk)
npm ci
```

The harness uses only Node built-ins and the OpenCode CLI binary; no additional npm install is required inside the eval directory.

## Running the harness

```bash
# Standard run (outputs to .eval/reports/ relative to repo root)
npm run eval

# Custom output directory
npx tsx .eval/harness.ts --output /tmp/my-eval-run

# Custom timeout (seconds, default 1200)
npx tsx .eval/harness.ts --timeout 900

# Dry run — prints the agent task prompt and exits without launching
npx tsx .eval/harness.ts --dry-run
```

## Expected output

After a successful run, the output directory contains:

```
.eval/reports/
├── eval-report-v<version>-<timestamp>.html   ← rendered HTML with 7+ sections + critique
├── eval-report-v<version>-<timestamp>.md     ← findings table + comparison (if prior run exists)
└── eval-report-previous.md                   ← rotated from prior run (fixed-name legacy path only)
```

Open the HTML report in a browser. You should see clearly labelled sections for:

1. **SDK Installation** — `npm install @mission_sciences/external-sdk`
2. **Account Balance** — `gw.balance()`
3. **Identify** — `gw.subjects.identify("…")`
4. **Directions** — `gw.directions.forSubject(entity)`
5. **Sources** — `gw.sources.search({ entityType: "person" })`
6. **Query → Wait** — `option.submit()` + `query.wait()`
7. **Profiles** — `result.profiles()`
8. **Critique** — structured evaluation across 6 dimensions

## Validating the report

A complete `eval-report.md` must satisfy all of the following:

- [ ] Contains exactly 6 rows in the findings table (one per `EvalDimension`)
- [ ] Each row has a `rating` value of 1–5
- [ ] Each row has a `severity` of `high`, `medium`, or `low`
- [ ] Each `artefactRef` names a real file/section in the SDK documentation
- [ ] Each `recommendedChange` is a concrete action (not a vague suggestion)
- [ ] No credential values appear in either output file

## Verifying credential safety

```bash
# Neither file should contain the actual credential values
grep -c "$GW_CLIENT_ID" .eval/reports/eval-report-*.html   # must print 0
grep -c "$GW_CLIENT_SECRET" .eval/reports/eval-report-*.html  # must print 0
grep -c "$GW_CLIENT_ID" .eval/reports/eval-report-*.md     # must print 0
```

## Comparison run

On the second and subsequent runs, `eval-report.md` will contain a "Comparison with previous run" section. Example expected format:

```markdown
## Comparison with previous run (run-id: abc123)

| Dimension | Previous | Current | Delta |
|-----------|----------|---------|-------|
| documentation_clarity | 3 | 4 | +1 ↑ |
| example_accuracy | 2 | 3 | +1 ↑ |
| …                    |   |   |       |
```

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|-------------|-----|
| Agent exits immediately with model error | `opencode.json` model ID wrong | Verify `amazon-bedrock/global.amazon.ergo-1.0` is available via `opencode models` |
| `eval-report-*.html` missing sections | Agent timed out | Increase `--timeout`; check network latency to External API |
| Credential retrieval fails | gw-test-data MCP server not running | Re-launch OpenCode to reload MCP servers |
| HTML is blank | Agent wrote to wrong path | Check `TMPDIR` permissions; run `--dry-run` to inspect the working directory path |
