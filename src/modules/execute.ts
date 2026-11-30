/**
 * Execution module.
 * FR-401: Create one fresh container per run; remove it on completion/failure/interruption.
 * FR-402: Copy the repository into the container; no bind-mount of host directories.
 * FR-403: Execute steps sequentially in a persistent shell session (cd/env carry over).
 * FR-404: Capture stdout, stderr, exit code, and duration for each step.
 * FR-405: Enforce per-step timeout (default 120s) and total-run timeout (default 900s).
 * FR-406: Stop at first failed step by default; mark remaining as not-run.
 * FR-407: Option to continue after failure.
 * FR-408: Limit container to 2 GB memory and 2 CPUs by default.
 * FR-409: Run as non-root user by default.
 * FR-410: No Docker socket mount, no privileged mode.
 * FR-411: No host env vars unless configured.
 * FR-412: Support disabling container network access.
 * NFR-R1: Container removed after every run, including Ctrl+C/runner cancellation.
 */
import { execSync, spawn, ChildProcess } from 'node:child_process';
import * as path from 'node:path';
import { Step, Config, DEFAULT_CONFIG } from '../types.js';

/** Active container for cleanup. */
let activeContainer: string | null = null;

/** Check Docker is available. */
export function checkDocker(): boolean {
  try {
    execSync('docker info', { stdio: 'pipe', timeout: 10000 });
    return true;
  } catch {
    return false;
  }
}

/** Generate a unique container name. */
function containerName(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `readme-exam-${ts}-${rand}`;
}

/**
 * FR-401, FR-402, FR-408–FR-412: Create a sandboxed container.
 */
export function createContainer(
  repoPath: string,
  config: Partial<Config> = {}
): string {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const name = containerName();

  const args = [
    'create',
    '--name', name,
    '--memory', cfg.memoryLimit,          // FR-408
    '--cpus', cfg.cpuLimit,               // FR-408
    '--security-opt', 'no-new-privileges', // FR-410
    ...(cfg.network === 'off' ? ['--network', 'none'] : []), // FR-412
    ...(cfg.allowRoot ? [] : ['--user', '1000:1000']),       // FR-409
    ...Object.entries(cfg.env).flatMap(([k, v]) => ['-e', `${k}=${v}`]), // FR-411
    cfg.image,
    'sleep', 'infinity',
  ];

  try {
    execSync(`docker ${args.join(' ')}`, { stdio: 'pipe', timeout: 60000 });
  } catch (err: any) {
    throw new Error(`Failed to create container: ${err.message}`);
  }

  execSync(`docker start ${name}`, { stdio: 'pipe', timeout: 30000 });

  // FR-402: Copy repository into container (no bind mount).
  const absRepo = path.resolve(repoPath);
  try {
    execSync(`docker cp "${absRepo}/." "${name}:/workspace"`, {
      stdio: 'pipe',
      timeout: 120000,
    });
  } catch (err: any) {
    try { execSync(`docker rm -f ${name}`, { stdio: 'pipe' }); } catch {}
    throw new Error(`Failed to copy repository into container: ${err.message}`);
  }

  // Fix ownership for non-root user.
  if (!cfg.allowRoot) {
    try {
      execSync(`docker exec ${name} chown -R 1000:1000 /workspace 2>/dev/null || true`, {
        stdio: 'pipe', timeout: 30000,
      });
    } catch { /* best effort */ }
  }

  activeContainer = name;
  return name;
}

/**
 * FR-403, FR-404, FR-405: Execute a single step in the container.
 */
export async function executeStep(
  container: string,
  step: Step,
  timeoutSeconds: number = DEFAULT_CONFIG.timeoutStep
): Promise<Step> {
  const start = Date.now();

  return new Promise<Step>((resolve) => {
    const args = [
      'exec', '-w', '/workspace',
      container,
      'bash', '-c', step.command,
    ];

    let stdout = '';
    let stderr = '';
    let killed = false;

    const proc: ChildProcess = spawn('docker', args, {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    proc.stdout?.on('data', (data: Buffer) => { stdout += data.toString(); });
    proc.stderr?.on('data', (data: Buffer) => { stderr += data.toString(); });

    const timer = setTimeout(() => {
      killed = true;
      proc.kill('SIGKILL');
    }, timeoutSeconds * 1000);

    proc.on('close', (code: number | null) => {
      clearTimeout(timer);
      const output = (stdout + '\n' + stderr).trim();

      step.exitCode = killed ? null : (code ?? 1);
      step.durationMs = Date.now() - start;

      if (killed) {
        step.status = 'failed';
        step.category = 'timeout';
        step.hint = `Step exceeded the ${timeoutSeconds}s timeout.`;
        step.excerpt = truncateExcerpt(output);
      } else if (code === 0) {
        step.status = 'passed';
      } else {
        step.status = 'failed';
        step.excerpt = truncateExcerpt(output);
      }

      resolve(step);
    });

    proc.on('error', (err: Error) => {
      clearTimeout(timer);
      step.status = 'failed';
      step.durationMs = Date.now() - start;
      step.category = 'unknown';
      step.hint = `Execution error: ${err.message}`;
      resolve(step);
    });
  });
}

/** FR-504: Truncate log to at most 50 lines. */
function truncateExcerpt(output: string): string {
  const lines = output.split('\n');
  if (lines.length <= 50) return output;
  return lines.slice(-50).join('\n');
}

/**
 * FR-403, FR-406, FR-407: Execute all steps sequentially with state persistence.
 */
export async function executeAllSteps(
  container: string,
  steps: Step[],
  config: Partial<Config> = {}
): Promise<Step[]> {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const totalStart = Date.now();

  // FR-403: Create a state file so cd and exports persist between steps.
  try {
    execSync(
      `docker exec ${container} bash -c "echo 'cd /workspace' > /tmp/.readme-exam-state.sh"`,
      { stdio: 'pipe' }
    );
  } catch { /* continue anyway */ }

  for (const step of steps) {
    if (step.status === 'skipped' || step.status === 'blocked') continue;

    // FR-405: Check total timeout.
    if (Date.now() - totalStart > cfg.timeoutTotal * 1000) {
      step.status = 'failed';
      step.category = 'timeout';
      step.hint = `Total run timeout of ${cfg.timeoutTotal}s exceeded.`;
      const idx = steps.indexOf(step);
      for (let i = idx + 1; i < steps.length; i++) {
        if (steps[i].status === 'not-run') { /* remain not-run */ }
      }
      break;
    }

    // Wrap command to source state, run, and save state (FR-403).
    const wrappedCommand = [
      'source /tmp/.readme-exam-state.sh 2>/dev/null;',
      step.command,
      '; __EXIT=$?;',
      'echo "cd $(pwd)" > /tmp/.readme-exam-state.sh;',
      'export -p >> /tmp/.readme-exam-state.sh;',
      'exit $__EXIT',
    ].join(' ');

    const originalCommand = step.command;
    const tempStep = { ...step, command: wrappedCommand };
    await executeStep(container, tempStep, cfg.timeoutStep);

    // Copy results back.
    step.command = originalCommand;
    step.status = tempStep.status;
    step.exitCode = tempStep.exitCode;
    step.durationMs = tempStep.durationMs;
    step.category = tempStep.category;
    step.hint = tempStep.hint;
    step.excerpt = tempStep.excerpt;

    // FR-406: Stop at first failure unless FR-407 continue is set.
    if (step.status === 'failed' && !cfg.continueOnFailure) {
      break;
    }
  }

  return steps;
}

/** FR-401 / NFR-R1: Remove the container. */
export function removeContainer(name: string): void {
  try {
    execSync(`docker rm -f ${name}`, { stdio: 'pipe', timeout: 10000 });
  } catch { /* best effort */ }
  if (activeContainer === name) activeContainer = null;
}

/** NFR-R1: Set up cleanup on SIGINT/SIGTERM/exit/uncaughtException. */
export function setupCleanup(): void {
  const cleanup = () => { if (activeContainer) removeContainer(activeContainer); };
  process.on('SIGINT', () => { cleanup(); process.exit(130); });
  process.on('SIGTERM', () => { cleanup(); process.exit(143); });
  process.on('exit', cleanup);
  process.on('uncaughtException', (err) => {
    console.error('Uncaught exception:', err);
    cleanup();
    process.exit(1);
  });
}

/** Get active container name (for testing). */
export function getActiveContainer(): string | null {
  return activeContainer;
}
