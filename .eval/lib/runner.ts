import { copyFileSync, createWriteStream, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const TEMPLATE_DIR = join(__dirname, '..', 'templates');

export interface RunnerOptions {
  sdkDocsPath: string;
  devDocsPath: string;
  outputHtmlPath: string;
  workDir: string;
  timeoutMs: number;
  env: Record<string, string>;
}

export interface RunnerResult {
  completed: boolean;
  durationMs: number;
  agentLogPath: string;
}

export async function runAgent(options: RunnerOptions): Promise<RunnerResult> {
  const { sdkDocsPath, devDocsPath, outputHtmlPath, workDir, timeoutMs, env } = options;
  const startTime = Date.now();
  const agentLogPath = join(workDir, 'agent.log');

  // Write model configuration so the agent session uses ergo-1.0 (global).
  writeFileSync(
    join(workDir, 'opencode.json'),
    JSON.stringify({ model: 'amazon-bedrock/global.amazon.ergo-1.0' }),
  );

  // Pin @mission_sciences packages to the public npm registry so the agent
  // installs from npmjs.org rather than any CodeArtifact registry that may
  // be configured in the outer environment.
  writeFileSync(
    join(workDir, '.npmrc'),
    '@mission_sciences:registry=https://registry.npmjs.org/\n',
  );

  // Place the blank starter page in the working directory.
  copyFileSync(join(TEMPLATE_DIR, 'starter.html'), join(workDir, 'index.html'));

  // Compose the task prompt from the template.
  const promptTemplate = readFileSync(join(TEMPLATE_DIR, 'task-prompt.md'), 'utf8');
  const prompt = promptTemplate
    .replaceAll('{{SDK_DOCS_PATH}}', sdkDocsPath)
    .replaceAll('{{DEV_DOCS_PATH}}', devDocsPath)
    .replaceAll('{{OUTPUT_HTML_PATH}}', outputHtmlPath);

  return new Promise((resolve) => {
    const child = spawn('opencode', ['--prompt', prompt, '--auto', workDir], {
      cwd: workDir,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const logStream = createWriteStream(agentLogPath, { flags: 'a' });
    child.stdout.pipe(logStream);
    child.stderr.pipe(logStream);

    let resolved = false;

    const timer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        child.kill('SIGTERM');
        resolve({ completed: false, durationMs: timeoutMs, agentLogPath });
      }
    }, timeoutMs);

    child.on('close', () => {
      if (!resolved) {
        resolved = true;
        clearTimeout(timer);
        resolve({ completed: true, durationMs: Date.now() - startTime, agentLogPath });
      }
    });

    child.on('error', (err) => {
      if (!resolved) {
        resolved = true;
        clearTimeout(timer);
        logStream.write(`\n[runner] spawn error: ${err.message}\n`);
        resolve({ completed: false, durationMs: Date.now() - startTime, agentLogPath });
      }
    });
  });
}
