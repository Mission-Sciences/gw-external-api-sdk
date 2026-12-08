---
title: "SDK Agent Evaluation Test"
status: draft
type: feature
domain: platform
parent: ""
roadmap_entry: "064"
program_epic: ""
---

# Feature Specification: SDK Agent Evaluation Test

**Feature Branch**: `feat/064-sdk-agent-eval`

**Created**: 2026-12-08

**Status**: Draft

## Overview

An automated evaluation harness that measures how well an AI agent can consume the External API SDK using only the published documentation and instructions. The harness presents the agent with a minimal HTML page representing a pretend integrator project, instructs it to implement the SDK end-to-end, and then requires it to produce a structured critique of the SDK, its documentation, and the implementation experience. The critique feeds directly into the next SDK improvement cycle.

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Run the evaluation harness (Priority: P1)

A developer or product owner wants to know whether the SDK's published documentation is sufficient for an AI agent to implement a working integration without any human assistance beyond the initial task prompt. They run a single CLI command and receive a rendered HTML page showing each SDK call's output, plus a structured evaluation report.

**Why this priority**: The entire value of this harness is the unassisted end-to-end flow. If the agent cannot complete the integration from the published instructions alone, the harness has failed its primary purpose.

**Independent Test**: Run the harness CLI command. Within the configured timeout, the HTML output file exists, every SDK call section is populated with real API responses, and the evaluation report is present.

**Acceptance Scenarios**:

1. **Given** a developer runs the harness CLI command, **When** the agent completes, **Then** an HTML file is produced at the designated output path containing rendered sections for each SDK operation and a critique section.
2. **Given** the agent follows only the AGENT_SETUP.md instructions, **When** it calls `subjects.identify()`, `directions.forSubject()`, `option.submit()`, `query.wait()`, and `result.profiles()` in sequence, **Then** each call's response is appended to the HTML page as it completes.
3. **Given** the agent finishes the implementation, **When** the critique phase runs, **Then** the report covers: clarity of documentation, correctness of code examples, friction points encountered, missing information discovered, and an overall ease-of-use rating (1–5).
4. **Given** the External API returns an error on any call, **When** the agent encounters the error, **Then** the error is displayed in the HTML output and the agent notes it in the critique rather than aborting silently.

---

### User Story 2 — Evaluate the critique output for actionability (Priority: P1)

A product owner receives the evaluation report and needs to map each critique point to a specific SDK artefact (documentation file, code example, error message, or API behaviour) that can be improved in the next release.

**Why this priority**: An evaluation that cannot be acted on is noise. The report must be structured enough to create Jira issues directly from it.

**Independent Test**: The report contains at minimum: a numbered list of findings, an artefact reference for each finding, a severity rating (high/medium/low), and a recommended change.

**Acceptance Scenarios**:

1. **Given** the critique is generated, **When** reviewed by a developer, **Then** each finding references the specific documentation section, code example, or SDK behaviour it relates to.
2. **Given** the critique includes ease-of-use metrics, **When** compared with the previous cycle's report, **Then** improvement or regression across the tracked dimensions is visible.

---

## Functional Requirements

### FR-001 — Pretend-integrator starting page

The harness creates a minimal local HTML page that represents the starting state of a new integrator project: a blank `index.html` with no SDK installation, no credentials wired, and a placeholder comment reading `<!-- SDK OUTPUT GOES HERE -->`.

### FR-002 — Agent task prompt

The harness composes a task prompt for the agent that:
- Points the agent at the SDK's `AGENT_SETUP.md` and the `typescript-sdk.mdx` documentation page as its only permitted sources of instruction.
- Instructs the agent to install the SDK, wire the e2e-test credentials (retrieved from gw-auth), and implement the full core workflow: identify → directions → submit → wait → profiles.
- Instructs the agent to append each call's output as an HTML section to the output page as it completes.
- After implementation, instructs the agent to perform a stern, direct critique of the SDK, documentation, and process and append the report as a final HTML section.

### FR-003 — Credential injection

The harness retrieves `GW_CLIENT_ID` and `GW_CLIENT_SECRET` for the e2e-test service account from gw-auth (AWS SSM or the `gw-test-data` MCP server) and injects them into the agent's environment. Credentials are never written to the HTML output or committed to source control.

### FR-004 — Agent execution via OpenCode CLI

The harness launches the agent using the OpenCode CLI (`opencode run`) with:
- Model: `ergo-1.0` (global)
- Working directory: a temporary directory containing the starting HTML page
- Timeout: configurable, defaulting to 20 minutes

### FR-005 — Live HTML output

The agent appends a clearly labelled `<section>` to the HTML page for each of the following operations as they complete:
1. SDK installation (`npm install`)
2. `gw.balance()` — account balance check
3. `gw.subjects.identify()` — entity resolution
4. `gw.directions.forSubject()` — dataset directions
5. `gw.sources.search()` — dataset catalogue browse
6. `query.submit()` → `query.wait()` — query submission and polling
7. `result.profiles()` — profile consumption
8. Critique report

Each section displays: the method called, the sanitised request parameters (credentials redacted), the response summary, and any errors encountered.

### FR-006 — Critique report structure

The critique section must address each of the following dimensions with a rating (1–5) and a written finding:
- Documentation clarity (is AGENT_SETUP.md sufficient to get started without external help?)
- Code example accuracy (do the examples in the documentation match the actual SDK behaviour?)
- Error message quality (are error messages actionable?)
- Credential and authentication flow (how much friction to get a working token?)
- End-to-end latency and timeout guidance (is the default wait timeout communicated clearly?)
- Overall ease of use

Each finding must cite the specific documentation section or SDK behaviour it refers to, and propose a concrete improvement.

### FR-007 — Evaluation artefact

The harness writes two output files to a configurable output directory:
1. `eval-output.html` — the agent-produced HTML page with all SDK call sections and the critique.
2. `eval-report.md` — a machine-readable markdown version of the critique, structured as a table of findings with severity (high/medium/low), artefact reference, and recommended change.

### FR-008 — Comparison with previous cycle

If a previous `eval-report.md` exists in the output directory, the harness appends a diff summary section to `eval-report.md` showing which dimensions improved, regressed, or held steady since the last run.

## Success Criteria

1. The harness runs to completion unattended in under 25 minutes from a single CLI invocation.
2. The agent completes the full core workflow (identify → directions → submit → wait → profiles) using only the published documentation, without human intervention.
3. `eval-output.html` is a valid HTML file containing at least 7 labelled sections (one per FR-005 operation).
4. `eval-report.md` contains at least 6 findings (one per FR-006 dimension), each with a severity rating and a concrete improvement recommendation.
5. All e2e-test credentials are injected at runtime and absent from both output files.
6. When run on consecutive releases, the harness produces a diff summary that allows a reviewer to determine whether SDK usability improved.

## Assumptions

- The gw-test-data MCP server or AWS SSM holds a valid e2e-test service account with sufficient token balance to run the full core workflow.
- The environment running the harness has the OpenCode CLI installed and authenticated, and the `ergo-1.0` model is available.
- The harness is intended to run in a development environment (not in production), consuming the dev External API endpoint.
- The agent's only permitted knowledge sources are the two SDK documentation artefacts listed in FR-002; it must not use live web search or any other documentation.
- A "run" of the evaluation harness is a single end-to-end execution; there is no partial resume.

## Affected repositories *(mandatory; filled in by speckit.gw.impact)*

| Order | Repository | Role | Depends on | Reason |
|-------|------------|------|------------|--------|
| 1 | gw-external-api-sdk | testing | - | Harness lives here; exercises the SDK and its documentation |

**Multi-repo**: no
