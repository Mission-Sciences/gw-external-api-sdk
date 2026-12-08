# Data Model: SDK Agent Evaluation Test

**Feature**: 064-sdk-agent-eval
**Date**: 2026-12-08

## Core Types

### `EvalFinding`

One row in the evaluation report. Represents the agent's critique of a single SDK dimension.

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `index` | `number` | ✅ | Sequential row number (1-based) |
| `dimension` | `EvalDimension` | ✅ | Which aspect of the SDK is evaluated |
| `rating` | `1 \| 2 \| 3 \| 4 \| 5` | ✅ | Agent-assigned score; 5 = excellent |
| `severity` | `'high' \| 'medium' \| 'low'` | ✅ | Impact of the finding on integrator success |
| `artefactRef` | `string` | ✅ | Specific file/section/method being cited (e.g. `"AGENT_SETUP.md §Notes"`) |
| `finding` | `string` | ✅ | Concise description of what was observed |
| `recommendedChange` | `string` | ✅ | Specific, actionable improvement |

### `EvalDimension` (enum)

```typescript
type EvalDimension =
  | 'documentation_clarity'
  | 'example_accuracy'
  | 'error_message_quality'
  | 'auth_flow'
  | 'timeout_guidance'
  | 'overall_ease_of_use';
```

### `SdkCallRecord`

Represents the output of one SDK operation appended to the HTML page.

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `operationId` | `string` | ✅ | HTML section `id` attribute (e.g. `op-balance`) |
| `operationName` | `string` | ✅ | Human-readable label (e.g. `"gw.balance()"`) |
| `sanitisedParams` | `string` | ✅ | Request parameters with credentials redacted |
| `responseSummary` | `string` | ✅ | Truncated response or error message |
| `status` | `'success' \| 'error'` | ✅ | Outcome |
| `note` | `string` | optional | Short agent commentary on this call |

### `EvalReport`

The complete output of one harness run.

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `runId` | `string` | ✅ | UUID for this run |
| `timestamp` | `string` | ✅ | ISO 8601 start time |
| `sdkVersion` | `string` | ✅ | `package.json` version at run time |
| `modelId` | `string` | ✅ | `"amazon-bedrock/global.amazon.ergo-1.0"` |
| `durationMs` | `number` | ✅ | Wall-clock time from agent start to completion |
| `sdkCalls` | `SdkCallRecord[]` | ✅ | One per FR-005 operation (7 expected) |
| `findings` | `EvalFinding[]` | ✅ | One per FR-006 dimension (6 expected) |
| `agentCompleted` | `boolean` | ✅ | Whether the agent finished within timeout |
| `previousRunId` | `string \| null` | optional | Run ID of the report being compared against |

### `DimensionDelta`

Used in the comparison section of `eval-report.md`.

| Field | Type | Description |
|-------|------|-------------|
| `dimension` | `EvalDimension` | Which dimension |
| `previousRating` | `number` | Rating from the prior run |
| `currentRating` | `number` | Rating from this run |
| `delta` | `number` | `currentRating - previousRating` (positive = improvement) |

## State Transitions

The harness follows a linear flow with no loops:

```
INIT → CREDENTIALS_FETCHED → WORKDIR_READY → AGENT_RUNNING → AGENT_DONE → REPORT_WRITTEN → DONE
                                                               ↓
                                                        AGENT_TIMED_OUT → PARTIAL_REPORT_WRITTEN → DONE
```

## File Paths

| File | Lifecycle | Description |
|------|-----------|-------------|
| `<tmpdir>/index.html` | Created by harness; written by agent | The live HTML output page |
| `<tmpdir>/opencode.json` | Created by harness before agent launch | Model configuration |
| `<outputDir>/eval-output.html` | Copied from tmpdir after agent completes | Final HTML artefact |
| `<outputDir>/eval-report.md` | Written by harness reporter | Machine-readable findings |
| `<outputDir>/eval-report-previous.md` | Renamed from prior `eval-report.md` | Comparison baseline |
