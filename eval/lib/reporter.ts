import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DimensionDelta, EvalDimension, EvalFinding, EvalReport, SdkCallRecord } from './types.js';

// ---------------------------------------------------------------------------
// HTML parsing — T010
// ---------------------------------------------------------------------------

/** Extract text content from the first tag matching the given class. */
function extractTagText(html: string, tag: string, className: string): string {
  const re = new RegExp(`<${tag}[^>]*class="${className}"[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  return html.match(re)?.[1]?.trim() ?? '';
}

/** Parse all <section id="op-*"> elements into SdkCallRecord objects. */
export function parseSdkCalls(html: string): SdkCallRecord[] {
  if (!html) return [];
  const sectionRe = /<section[^>]*id="(op-[^"]+)"[^>]*>([\s\S]*?)<\/section>/gi;
  const records: SdkCallRecord[] = [];
  let match: RegExpExecArray | null;

  while ((match = sectionRe.exec(html)) !== null) {
    const [, id, body] = match;
    if (!id || !body) continue;

    const h2Re = /<h2[^>]*>([\s\S]*?)<\/h2>/i;
    const operationName = body.match(h2Re)?.[1]?.trim() ?? id;

    const sanitisedParams = extractTagText(body, 'pre', 'request');
    const responseSummary = extractTagText(body, 'pre', 'response');
    const statusText = extractTagText(body, 'p', 'status');
    const status: 'success' | 'error' = statusText.toLowerCase().startsWith('error') ? 'error' : 'success';
    const note = statusText.replace(/^(success|error)\s*:\s*/i, '').trim() || undefined;

    records.push({ operationId: id, operationName, sanitisedParams, responseSummary, status, note });
  }

  return records;
}

const DIMENSION_KEYS: EvalDimension[] = [
  'documentation_clarity',
  'example_accuracy',
  'error_message_quality',
  'auth_flow',
  'timeout_guidance',
  'overall_ease_of_use',
];

/** Parse the <section id="critique"> element into EvalFinding objects. */
export function parseFindings(html: string): EvalFinding[] {
  if (!html) return [];
  const critiqueRe = /<section[^>]*id="critique"[^>]*>([\s\S]*?)<\/section>/i;
  const critiqueBody = html.match(critiqueRe)?.[1];
  if (!critiqueBody) return [];

  const divRe = /<div[^>]*data-dimension="([^"]+)"[^>]*>([\s\S]*?)<\/div>/gi;
  const findings: EvalFinding[] = [];
  let match: RegExpExecArray | null;
  let index = 1;

  while ((match = divRe.exec(critiqueBody)) !== null) {
    const [, dimension, body] = match;
    if (!dimension || !body) continue;

    const ratingMatch = body.match(/Rating:\s*([1-5])/i);
    const severityMatch = body.match(/Severity:\s*(high|medium|low)/i);
    const artefactMatch = body.match(/Artefact:\s*([^\n<]+)/i);
    const findingMatch = body.match(/<p[^>]*class="finding-text"[^>]*>([\s\S]*?)<\/p>/i);
    const recommendationMatch = body.match(/<p[^>]*class="recommendation"[^>]*>.*?:\s*([\s\S]*?)<\/p>/i);

    const rawRating = parseInt(ratingMatch?.[1] ?? '3', 10);
    const rating = (Math.min(5, Math.max(1, rawRating)) as 1 | 2 | 3 | 4 | 5);
    const rawSeverity = severityMatch?.[1]?.toLowerCase();
    const severity: 'high' | 'medium' | 'low' =
      rawSeverity === 'high' || rawSeverity === 'medium' || rawSeverity === 'low'
        ? rawSeverity
        : rating <= 2 ? 'high' : rating === 3 ? 'medium' : 'low';

    findings.push({
      index: index++,
      dimension: dimension as EvalDimension,
      rating,
      severity,
      artefactRef: artefactMatch?.[1]?.trim() ?? 'unknown',
      finding: findingMatch?.[1]?.replace(/<[^>]+>/g, '').trim() ?? '',
      recommendedChange: recommendationMatch?.[1]?.replace(/<[^>]+>/g, '').trim() ?? '',
    });
  }

  // If the agent didn't use data-dimension attributes, attempt plain text extraction per dimension.
  if (findings.length === 0 && critiqueBody.length > 50) {
    for (let i = 0; i < DIMENSION_KEYS.length; i++) {
      findings.push({
        index: i + 1,
        dimension: DIMENSION_KEYS[i]!,
        rating: 3,
        severity: 'medium',
        artefactRef: 'critique section (unparseable format)',
        finding: 'Agent critique present but could not be parsed into structured fields.',
        recommendedChange: 'Ensure agent follows the HTML format in task-prompt.md.',
      });
    }
  }

  return findings;
}

// ---------------------------------------------------------------------------
// Report writing — T011
// ---------------------------------------------------------------------------

function findingsTable(findings: EvalFinding[]): string {
  const header =
    '| # | Dimension | Rating (1-5) | Severity | Artefact Reference | Finding | Recommended Change |\n' +
    '|---|-----------|--------------|----------|-------------------|---------|-------------------|';
  const rows = findings.map(
    (f) =>
      `| ${f.index} | ${f.dimension} | ${f.rating} | ${f.severity} | ${f.artefactRef} | ${f.finding.replace(/\|/g, '\\|')} | ${f.recommendedChange.replace(/\|/g, '\\|')} |`,
  );
  return [header, ...rows].join('\n');
}

export async function writeReport(report: EvalReport, outputDir: string, reportPath?: string): Promise<void> {
  const resolvedReportPath = reportPath ?? join(outputDir, 'eval-report.md');
  const previousPath = join(outputDir, 'eval-report-previous.md');

  // Rotate previous report (only for the legacy fixed-name path).
  let previousMarkdown: string | null = null;
  const legacyPath = join(outputDir, 'eval-report.md');
  if (!reportPath && existsSync(legacyPath)) {
    // Normal case: rotate existing current report to previous.
    previousMarkdown = readFileSync(legacyPath, 'utf8');
    renameSync(legacyPath, previousPath);
  } else if (existsSync(previousPath)) {
    // Comparison report was pre-staged as eval-report-previous.md directly.
    previousMarkdown = readFileSync(previousPath, 'utf8');
  }

  const lines: string[] = [
    `# SDK Evaluation Report`,
    ``,
    `**Run ID**: ${report.runId}`,
    `**Timestamp**: ${report.timestamp}`,
    `**SDK version**: ${report.sdkVersion}`,
    `**Model**: ${report.modelId}`,
    `**Duration**: ${Math.round(report.durationMs / 1000)}s`,
    `**Agent completed**: ${report.agentCompleted ? '✅ yes' : '⚠️ timed out'}`,
    ``,
    `## SDK Calls (${report.sdkCalls.length} recorded)`,
    ``,
    `| Operation | Status | Note |`,
    `|-----------|--------|------|`,
    ...report.sdkCalls.map(
      (c) => `| ${c.operationName} | ${c.status} | ${c.note ?? ''} |`,
    ),
    ``,
    `## Findings (${report.findings.length} dimensions evaluated)`,
    ``,
    findingsTable(report.findings),
  ];

  // T012: Comparison section.
  if (previousMarkdown) {
    const deltas = computeDeltas(report.findings, previousMarkdown);
    if (deltas.length > 0) {
      lines.push(``, `## Comparison with previous run`);
      if (report.previousRunId) lines.push(`**Previous run ID**: ${report.previousRunId}`);
      lines.push(
        ``,
        `| Dimension | Previous | Current | Delta |`,
        `|-----------|----------|---------|-------|`,
        ...deltas.map((d) => {
          const arrow = d.delta > 0 ? '↑' : d.delta < 0 ? '↓' : '→';
          const sign = d.delta > 0 ? '+' : '';
          return `| ${d.dimension} | ${d.previousRating} | ${d.currentRating} | ${sign}${d.delta} ${arrow} |`;
        }),
      );
    }
  }

  writeFileSync(resolvedReportPath, lines.join('\n') + '\n');
}

// ---------------------------------------------------------------------------
// Delta computation — T012
// ---------------------------------------------------------------------------

export function computeDeltas(current: EvalFinding[], previousMarkdown: string): DimensionDelta[] {
  // Parse previous ratings from the findings table in the previous report.
  const tableRe = /\|\s*(\d+)\s*\|\s*([\w_]+)\s*\|\s*(\d)\s*\|/g;
  const previousRatings = new Map<string, number>();
  let m: RegExpExecArray | null;
  while ((m = tableRe.exec(previousMarkdown)) !== null) {
    const [, , dimension, rating] = m;
    if (dimension && rating) previousRatings.set(dimension, parseInt(rating, 10));
  }

  return current
    .filter((f) => previousRatings.has(f.dimension))
    .map((f) => ({
      dimension: f.dimension,
      previousRating: previousRatings.get(f.dimension)!,
      currentRating: f.rating,
      delta: f.rating - previousRatings.get(f.dimension)!,
    }));
}
