# SDK Agent Evaluation Harness

Runs an OpenCode agent (`ergo-1.0 global`) against the published SDK documentation to measure whether the docs alone are sufficient for a new integrator to implement the full core workflow.

## Quick start

```bash
# Install dependencies (from repository root)
npm ci

# Run the evaluation against dev
npm run eval

# See all options
npm run eval -- --help
```

Output is written to `.eval/reports/eval-report-<version>-<timestamp>.html` and `.eval/reports/eval-report-<version>-<timestamp>.md`.

## Full validation guide

See [`.specify/specs/064-sdk-agent-eval/quickstart.md`](../.specify/specs/064-sdk-agent-eval/quickstart.md) for prerequisites, expected output structure, credential safety checks, and troubleshooting.

## Options

| Flag | Default | Description |
|------|---------|-------------|
| `--output <dir>` | `.eval/reports` | Directory for output files |
| `--timeout <sec>` | `1200` (20 min) | Agent execution ceiling |
| `--dry-run` | — | Print the composed task prompt and exit |
