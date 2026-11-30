/**
 * README Exam — Main orchestration.
 * Pipeline: parse → plan → safety → execute → diagnose → report.
 * C-2: No network service operated by LarpinTech.
 * C-3: No AI or language-model components.
 * NFR-PR1: No telemetry.
 * NFR-S1: No data transmitted externally.
 * NFR-S2: No host credentials read or forwarded.
 */
import * as path from 'node:path';
import * as fs from 'node:fs';
import { findReadme, parseReadme } from './modules/parse.js';
import { buildPlan } from './modules/plan.js';
import { applySafetyRules } from './modules/safety.js';
import { createContainer, executeAllSteps, removeContainer, checkDocker, setupCleanup } from './modules/execute.js';
import { diagnoseAllSteps } from './modules/diagnose.js';
import { buildReport, writeReports, formatTerminal, formatMarkdown, computeResult, computeExitCode } from './modules/report.js';
import { loadConfig, mergeCliOptions } from './modules/config.js';
import { Config, DEFAULT_CONFIG, EXIT_CODES, Report } from './types.js';

export interface RunOptions {
  targetDir?: string;
  configPath?: string;
  cliOptions?: Partial<Config>;
}

export interface RunResultOutput {
  report: Report;
  exitCode: number;
}

/**
 * Main entry point: run README Exam on a directory.
 */
export async function run(options: RunOptions = {}): Promise<RunResultOutput> {
  const targetDir = path.resolve(options.targetDir ?? '.');
  const startedAt = new Date();

  // NFR-R1: Set up container cleanup on interruption.
  setupCleanup();

  // 1. Load configuration (FR-801 to FR-803).
  const { config: fileConfig, errors: configErrors } = loadConfig(targetDir, options.configPath);
  if (configErrors.length > 0) {
    // NFR-U2: State what happened and what to do.
    console.error('Configuration errors:');
    for (const err of configErrors) {
      console.error(`  ✗ ${err}`);
    }
    return {
      report: buildReport([], '', fileConfig.image, startedAt, Date.now() - startedAt.getTime()),
      exitCode: EXIT_CODES.CONFIG_ERROR,
    };
  }

  // FR-806: Merge CLI options.
  const config = mergeCliOptions(fileConfig, options.cliOptions ?? {});

  // 2. Find README (FR-101).
  const readmePath = findReadme(targetDir);
  if (!readmePath) {
    console.error(`✗ No README found in ${targetDir}`);
    console.error('  Create a README.md file with shell code blocks to test.');
    return {
      report: buildReport([], targetDir, config.image, startedAt, Date.now() - startedAt.getTime()),
      exitCode: EXIT_CODES.CONFIG_ERROR, // FR-107: exit code 2
    };
  }

  // 3. Parse README (FR-102 to FR-106).
  const content = fs.readFileSync(readmePath, 'utf-8');
  const blocks = parseReadme(content, config.languages);

  if (blocks.length === 0) {
    console.error(`✗ No runnable code blocks found in ${readmePath}`);
    console.error('  Add fenced code blocks with bash/sh/shell language labels.');
    return {
      report: buildReport([], readmePath, config.image, startedAt, Date.now() - startedAt.getTime()),
      exitCode: EXIT_CODES.CONFIG_ERROR, // FR-107: exit code 2
    };
  }

  // 4. Build plan (FR-201 to FR-207).
  let steps = buildPlan(blocks, config.skip);

  if (steps.length === 0) {
    console.error(`✗ All code blocks were skipped in ${readmePath}`);
    return {
      report: buildReport([], readmePath, config.image, startedAt, Date.now() - startedAt.getTime()),
      exitCode: EXIT_CODES.CONFIG_ERROR,
    };
  }

  // 5. Apply safety rules (FR-301 to FR-306).
  steps = applySafetyRules(steps, { interactive: false });

  // 6. If dry-run, skip execution.
  if (config.dryRun) {
    const durationMs = Date.now() - startedAt.getTime();
    const report = buildReport(steps, readmePath, config.image, startedAt, durationMs);
    if (config.format === 'terminal' || config.format === 'markdown') {
      console.log(formatTerminal(report));
      console.log('(Dry run — no commands were executed)');
    }
    writeReports(report, config.outDir, config);
    return { report, exitCode: computeExitCode(report.result, steps) };
  }

  // 7. Check Docker (FR-401 precondition).
  if (!checkDocker()) {
    console.error('✗ Docker is not available.');
    console.error('  Install Docker and ensure the daemon is running.');
    return {
      report: buildReport(steps, readmePath, config.image, startedAt, Date.now() - startedAt.getTime()),
      exitCode: EXIT_CODES.ENV_ERROR, // Appendix B: code 4
    };
  }

  // 8. Create container and execute (FR-401 to FR-412).
  let container: string | null = null;
  try {
    container = createContainer(targetDir, config);
    steps = await executeAllSteps(container, steps, config);

    // 9. Diagnose failures (FR-501 to FR-504).
    steps = diagnoseAllSteps(steps);
  } finally {
    // FR-401: Always remove container.
    if (container) removeContainer(container);
  }

  // 10. Report (FR-601 to FR-606).
  const durationMs = Date.now() - startedAt.getTime();
  const report = buildReport(steps, readmePath, config.image, startedAt, durationMs);

  if (config.format === 'terminal') {
    console.log(formatTerminal(report));
  } else if (config.format === 'json') {
    console.log(JSON.stringify(report, null, 2));
  } else if (config.format === 'markdown') {
    console.log(formatMarkdown(report, config.reportLink));
  }

  writeReports(report, config.outDir, config);

  return { report, exitCode: computeExitCode(report.result, steps) };
}

// Re-export for library consumers.
export * from './types.js';
export { findReadme, parseReadme } from './modules/parse.js';
export { buildPlan, hasPlaceholder, isInteractive, classifyType } from './modules/plan.js';
export { applySafetyRules } from './modules/safety.js';
export { diagnoseStep, diagnoseAllSteps } from './modules/diagnose.js';
export { buildReport, formatTerminal, formatMarkdown, generateBadge, computeResult, computeExitCode } from './modules/report.js';
export { loadConfig, mergeCliOptions } from './modules/config.js';
