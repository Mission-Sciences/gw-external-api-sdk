#!/usr/bin/env tsx
/**
 * SDK Agent Evaluation Harness
 *
 * Launches an OpenCode agent (ergo-1.0 global) in a fresh temp directory,
 * instructs it to implement the External API SDK using only the published
 * documentation, and collects the resulting HTML + critique into an eval report.
 *
 * Usage:
 *   npm run eval
 *   npm run eval -- --output /tmp/my-eval --timeout 900
 *   npm run eval -- --dry-run
 */

import { mkdirSync, mkdtempSync, copyFileSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { getE2eCredentials } from './lib/credentials.js';
import { runAgent } from './lib/runner.js';
import { parseSdkCalls, parseFindings, writeReport } from './lib/reporter.js';
import type { EvalReport } from './lib/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ---------------------------------------------------------------------------
// CLI argument parsing
// ---------------------------------------------------------------------------

function parseArgs(argv: string[]): { outputDir: string; timeoutMs: number; dryRun: boolean } {
  const args = argv.slice(2);
  // Default output dir is .eval/reports/ relative to this file (gitignored).
  let outputDir = resolve(dirname(__filename), 'reports');
  let timeoutMs = 1200 * 1000; // 20 min
  let dryRun = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--output' || arg === '-o') {
      outputDir = resolve(args[++i] ?? outputDir);
    } else if (arg === '--timeout') {
      const secs = parseInt(args[++i] ?? '1200', 10);
      timeoutMs = isNaN(secs) ? timeoutMs : secs * 1000;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: npm run eval [-- --output <dir>] [-- --timeout <seconds>] [-- --dry-run]',
      );
      process.exit(0);
    }
  }
  return { outputDir, timeoutMs, dryRun };
}

// ---------------------------------------------------------------------------
// Credential safety check
// ---------------------------------------------------------------------------

function assertNoCredentialsInFile(filePath: string, clientId: string, clientSecret: string): void {
  if (!existsSync(filePath)) return;
  const content = readFileSync(filePath, 'utf8');
  if (content.includes(clientId) || content.includes(clientSecret)) {
    throw new Error(
      `SECURITY: Credential value found in ${filePath}. ` +
        'The agent included a credential value in its output. Aborting.',
    );
  }
}

// ---------------------------------------------------------------------------
// Resolve SDK docs path and developer docs path
// ---------------------------------------------------------------------------

function resolveSdkDocsPath(): string {
  // Walk up from eval/ to find the repository root (contains AGENT_SETUP.md).
  let dir = __dirname;
  for (let i = 0; i < 4; i++) {
    if (existsSync(join(dir, 'AGENT_SETUP.md'))) return dir;
    dir = dirname(dir);
  }
  return resolve(__dirname, '..');
}

function resolveDevDocsPath(sdkDocsPath: string): string {
  // Walk up from the SDK root to find the GW project root that contains
  // gw-developer-docs as a sibling. This handles both the main checkout
  // and worktrees (which are nested deeper under worktrees/<repo>/<branch>/).
  let dir = resolve(sdkDocsPath);
  for (let i = 0; i < 6; i++) {
    const candidate = join(dir, 'gw-developer-docs');
    if (existsSync(join(candidate, 'docs', 'getting-started', 'typescript-sdk.mdx'))) {
      return resolve(candidate);
    }
    const parent = dirname(dir);
    if (parent === dir) break; // filesystem root
    dir = parent;
  }
  // Fall back to the SDK root so the template still resolves (file will be missing
  // but the agent will get an explicit "file not found" rather than a broken path).
  return sdkDocsPath;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const { outputDir, timeoutMs, dryRun } = parseArgs(process.argv);

  const sdkDocsPath = resolveSdkDocsPath();
  const devDocsPath = resolveDevDocsPath(sdkDocsPath);
  const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8')) as { version: string };

  if (dryRun) {
    const { readFileSync: rf } = await import('node:fs');
    const template = rf(join(__dirname, 'templates', 'task-prompt.md'), 'utf8');
    const composed = template
      .replaceAll('{{SDK_DOCS_PATH}}', sdkDocsPath)
      .replaceAll('{{OUTPUT_HTML_PATH}}', '/tmp/dry-run/index.html');
    console.log('=== DRY RUN — Agent task prompt ===\n');
    console.log(composed);
    console.log('\n=== END DRY RUN ===');
    console.log(`\nSDK docs path:  ${sdkDocsPath}`);
    console.log(`Dev docs path:  ${devDocsPath}`);
    console.log(`Output dir:     ${outputDir}`);
    console.log(`Timeout:       ${timeoutMs / 1000}s`);
    return;
  }

  // 1. Retrieve credentials.
  console.log('[harness] Retrieving e2e credentials…');
  const { clientId, clientSecret } = await getE2eCredentials();

  // 2. Create output and working directories.
  mkdirSync(outputDir, { recursive: true });
  const workDir = mkdtempSync(join(tmpdir(), 'gw-eval-'));
  const outputHtmlPath = join(workDir, 'index.html');

  console.log(`[harness] Working directory: ${workDir}`);
  console.log(`[harness] Output directory:  ${outputDir}`);
  console.log(`[harness] SDK docs path:     ${sdkDocsPath}`);
  console.log(`[harness] Timeout:           ${timeoutMs / 1000}s`);
  console.log('[harness] Launching agent…');

  // 3. Run the agent.
  const runId = crypto.randomUUID();
  const timestamp = new Date().toISOString();
  // Version-stamped filename: eval-report-v0.1.8-2026-12-10T14-00-00.html
  const stamp = `v${pkg.version}-${timestamp.replace(/:/g, '-').slice(0, 19)}`;
  const finalHtmlPath = join(outputDir, `eval-report-${stamp}.html`);
  const finalMdPath = join(outputDir, `eval-report-${stamp}.md`);
  const { completed, durationMs, agentLogPath } = await runAgent({
    sdkDocsPath,
    devDocsPath,
    outputHtmlPath,
    workDir,
    timeoutMs,
    env: {
      GW_CLIENT_ID: clientId,
      GW_CLIENT_SECRET: clientSecret,
      // The eval always tests against dev; tell the agent explicitly so it
      // doesn't fall back to the prod default and waste a token-exchange failure.
      GW_ENVIRONMENT: process.env['GW_ENVIRONMENT'] ?? 'dev',
    },
  });

  console.log(
    `[harness] Agent ${completed ? 'completed' : 'timed out'} in ${Math.round(durationMs / 1000)}s`,
  );
  console.log(`[harness] Agent log: ${agentLogPath}`);

  // 4. Copy HTML output (even if partial), injecting version into the title.
  if (existsSync(outputHtmlPath)) {
    const rawHtml = readFileSync(outputHtmlPath, 'utf8');
    const versionedHtml = rawHtml.replace(
      /<title>([^<]*)<\/title>/,
      `<title>$1 — SDK v${pkg.version} — ${timestamp.slice(0, 10)}</title>`,
    );
    const { writeFileSync } = await import('node:fs');
    writeFileSync(finalHtmlPath, versionedHtml);
    console.log(`[harness] HTML output: ${finalHtmlPath}`);
  } else {
    console.warn('[harness] No HTML output produced by agent.');
  }

  // 5. Parse HTML and build report.
  const html = existsSync(finalHtmlPath) ? readFileSync(finalHtmlPath, 'utf8') : '';
  const sdkCalls = parseSdkCalls(html);
  const findings = parseFindings(html);

  const report: EvalReport = {
    runId,
    timestamp,
    sdkVersion: pkg.version,
    modelId: 'amazon-bedrock/global.amazon.ergo-1.0',
    durationMs,
    agentCompleted: completed,
    sdkCalls,
    findings,
  };

  // 6. Write eval-report.md (version-stamped filename).
  await writeReport(report, outputDir, finalMdPath);
  console.log(`[harness] Report: ${finalMdPath}`);

  // 7. Credential safety assertion.
  assertNoCredentialsInFile(finalHtmlPath, clientId, clientSecret);
  assertNoCredentialsInFile(finalMdPath, clientId, clientSecret);

  // 8. Exit-gate checks (K-T02).
  //
  // Gate 0: Every step must have succeeded. Any error status means the eval failed.
  const failedSteps = sdkCalls.filter((c) => c.status === 'error');
  if (failedSteps.length > 0) {
    console.error('\n[harness] EVAL GATE FAILED: One or more steps returned error status:');
    for (const s of failedSteps) {
      console.error(`  ${s.operationId} (${s.operationName}): ${s.note ?? s.responseSummary.slice(0, 120)}`);
    }
    process.exit(1);
  }

  // Gate A: At least one ready binding must have submitted without dataset_not_found.
  //   The agent records the submit+wait result under id "op-query". A missing section
  //   or status=error means no binding submitted successfully.
  const submitCall = sdkCalls.find((c) => c.operationId === 'op-query');
  if (!submitCall || submitCall.status === 'error') {
    const detail = submitCall
      ? `op-query status=error — ${submitCall.note ?? 'no note'}`
      : 'op-query section absent from agent output';
    console.error('\n[harness] EVAL GATE FAILED: No ready binding submitted successfully.');
    console.error(`  ${detail}`);
    process.exit(1);
  }

  // Gate B: The first completed profile's plain() must not contain an "error" key.
  //   The agent records the profiles result under id "op-profiles". If the responseSummary
  //   parses as a JSON object that contains an "error" key, the first profile is a dataset
  //   error envelope rather than usable person data.
  const profileCall = sdkCalls.find((c) => c.operationId === 'op-profiles');
  if (profileCall) {
    const response = profileCall.responseSummary.trim();
    try {
      // Handle both direct plain() output and wrapped shapes the agent may produce.
      const parsed = JSON.parse(response) as unknown;
      const plainObj: unknown =
        parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) &&
        'plain' in (parsed as Record<string, unknown>)
          ? (parsed as Record<string, unknown>)['plain']
          : parsed;
      if (
        plainObj !== null &&
        typeof plainObj === 'object' &&
        !Array.isArray(plainObj) &&
        'error' in (plainObj as Record<string, unknown>)
      ) {
        console.error('\n[harness] EVAL GATE FAILED: First profile plain() contains an "error" key — dataset returned an error envelope, not person data.');
        console.error(`  op-profiles response: ${response.slice(0, 300)}`);
        process.exit(1);
      }
    } catch {
      // response is not JSON — not an error object; gate passes for this check.
    }
  }

  // 10. Clean up working directory on success.
  if (completed) {
    const { rmSync } = await import('node:fs');
    rmSync(workDir, { recursive: true, force: true });
  } else {
    console.log(`[harness] Working directory preserved for debugging: ${workDir}`);
  }

  console.log(`\n[harness] Done. SDK calls recorded: ${sdkCalls.length}. Findings: ${findings.length}.`);
  console.log(`[harness] HTML report: ${finalHtmlPath}`);

  // 11. Open the HTML report in the default browser.
  const openCmd = process.platform === 'win32' ? `start "" "${finalHtmlPath}"`
    : process.platform === 'darwin' ? `open "${finalHtmlPath}"`
    : `xdg-open "${finalHtmlPath}"`;
  exec(openCmd, (err) => {
    if (err) console.warn(`[harness] Could not open browser: ${err.message}`);
  });

  if (!completed) {
    console.warn('[harness] WARNING: Agent did not complete within timeout.');
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('[harness] Fatal error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
