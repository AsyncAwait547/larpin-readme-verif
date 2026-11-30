/**
 * Reporting module.
 * FR-601: Print terminal summary showing each step, verdict, and result.
 * FR-602: Write report.json conforming to Appendix C schema.
 * FR-603: Write report.md suitable for GitHub step summary.
 * FR-604: Write badge.json compatible with Shields.io endpoint format.
 * FR-605: Exit with codes defined in Appendix B.
 * FR-606: Optional report link line in report.md.
 * NFR-U3: Terminal report does not rely on colour alone — uses symbols and labels.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Step, Report, RunResult, Config, DEFAULT_CONFIG, EXIT_CODES } from '../types.js';

/** NFR-U3: Status symbols (not colour-dependent). */
const STATUS_SYMBOLS: Record<string, string> = {
  passed: '✓', failed: '✗', skipped: '⊘', blocked: '⊘', 'not-run': '·',
};
const STATUS_LABELS: Record<string, string> = {
  passed: 'PASS', failed: 'FAIL', skipped: 'SKIP', blocked: 'BLOCK', 'not-run': 'N/A',
};

/** Determine overall result from steps. */
export function computeResult(steps: Step[]): RunResult {
  const hasFailed = steps.some((s) => s.status === 'failed');
  const hasBlocked = steps.some((s) => s.status === 'blocked');
  if (hasFailed) return 'failed';
  if (hasBlocked && !steps.some((s) => s.status === 'passed')) return 'blocked';
  if (hasBlocked) return 'passed';
  if (steps.every((s) => s.status === 'passed' || s.status === 'skipped')) return 'passed';
  return 'error';
}

/** FR-605 / Appendix B: Determine exit code from result. */
export function computeExitCode(result: RunResult, _steps: Step[]): number {
  switch (result) {
    case 'passed':  return EXIT_CODES.ALL_PASSED;
    case 'failed':  return EXIT_CODES.STEP_FAILED;
    case 'blocked': return EXIT_CODES.STEPS_BLOCKED;
    case 'error':   return EXIT_CODES.CONFIG_ERROR;
    default:        return EXIT_CODES.CONFIG_ERROR;
  }
}

/** Build the report object (Appendix C). */
export function buildReport(
  steps: Step[], readmePath: string, image: string,
  startedAt: Date, durationMs: number
): Report {
  return {
    version: '0.1.0',
    result: computeResult(steps),
    readme: readmePath,
    startedAt: startedAt.toISOString(),
    durationMs,
    image,
    steps,
  };
}

/** FR-601: Terminal summary. NFR-U3: symbols + labels, not colour alone. */
export function formatTerminal(report: Report): string {
  const lines: string[] = [];
  lines.push('');
  lines.push('═══════════════════════════════════════════════');
  lines.push(`  README Exam — ${report.readme}`);
  lines.push('═══════════════════════════════════════════════');
  lines.push('');

  for (const step of report.steps) {
    const sym = STATUS_SYMBOLS[step.status] ?? '?';
    const lbl = STATUS_LABELS[step.status] ?? step.status;
    const vrd = step.verdict !== 'allowed' ? ` [${step.verdict.toUpperCase()}]` : '';
    lines.push(`  ${sym} Step ${step.id} [${lbl}]${vrd}  L${step.lines[0]}-${step.lines[1]}  ${step.type}`);
    lines.push(`    ${step.command.length > 72 ? step.command.slice(0, 69) + '...' : step.command}`);
    if (step.hint) lines.push(`    → ${step.hint}`);
    if (step.durationMs !== null) lines.push(`    ⏱ ${(step.durationMs / 1000).toFixed(1)}s`);
    lines.push('');
  }

  lines.push('───────────────────────────────────────────────');
  const c = (s: string) => report.steps.filter((st) => st.status === s).length;
  lines.push(
    `  Result: ${report.result.toUpperCase()}  |  ` +
    `${c('passed')} passed  ${c('failed')} failed  ${c('skipped')} skipped  ${c('blocked')} blocked  ${c('not-run')} not-run`
  );
  lines.push(`  Duration: ${(report.durationMs / 1000).toFixed(1)}s  |  Image: ${report.image}`);
  lines.push('═══════════════════════════════════════════════');
  lines.push('');
  return lines.join('\n');
}

/** FR-603, FR-606: Markdown report for GitHub step summary. */
export function formatMarkdown(report: Report, showLink: boolean = true): string {
  const lines: string[] = [];
  lines.push('# README Exam Report');
  lines.push('');
  const emoji = report.result === 'passed' ? '✅' : report.result === 'failed' ? '❌' : '⚠️';
  lines.push(`**Result:** ${emoji} ${report.result.toUpperCase()}`);
  lines.push(`**README:** \`${report.readme}\``);
  lines.push(`**Image:** \`${report.image}\``);
  lines.push(`**Duration:** ${(report.durationMs / 1000).toFixed(1)}s`);
  lines.push('');
  lines.push('## Steps');
  lines.push('');
  lines.push('| # | Status | Verdict | Type | Command | Duration | Category |');
  lines.push('|---|--------|---------|------|---------|----------|----------|');

  for (const step of report.steps) {
    const se = step.status === 'passed' ? '✅' : step.status === 'failed' ? '❌' :
               step.status === 'blocked' ? '🚫' : step.status === 'skipped' ? '⏭️' : '⬜';
    const cmd = step.command.length > 40 ? step.command.slice(0, 37) + '...' : step.command;
    const dur = step.durationMs !== null ? `${(step.durationMs / 1000).toFixed(1)}s` : '-';
    lines.push(`| ${step.id} | ${se} ${step.status} | ${step.verdict} | ${step.type} | \`${cmd}\` | ${dur} | ${step.category ?? '-'} |`);
  }

  const failedSteps = report.steps.filter((s) => s.status === 'failed');
  if (failedSteps.length > 0) {
    lines.push('');
    lines.push('## Failure Details');
    for (const step of failedSteps) {
      lines.push('');
      lines.push(`### Step ${step.id}: ${step.category ?? 'unknown'}`);
      lines.push(`**Command:** \`${step.command}\``);
      if (step.hint) lines.push(`**Hint:** ${step.hint}`);
      if (step.excerpt) {
        lines.push('');
        lines.push('<details><summary>Log excerpt</summary>');
        lines.push('');
        lines.push('```');
        lines.push(step.excerpt);
        lines.push('```');
        lines.push('');
        lines.push('</details>');
      }
    }
  }

  if (showLink) {
    lines.push('');
    lines.push('---');
    lines.push('*Tested by [README Exam](https://github.com/larpintech/readme-exam)*');
  }

  lines.push('');
  return lines.join('\n');
}

/** FR-604: Shields.io endpoint badge. */
export function generateBadge(result: RunResult): object {
  const colors: Record<string, string> = {
    passed: 'brightgreen', failed: 'red', blocked: 'orange', error: 'lightgrey',
  };
  return { schemaVersion: 1, label: 'README', message: result, color: colors[result] ?? 'lightgrey' };
}

/** FR-602 to FR-604: Write all output files. */
export function writeReports(report: Report, outDir: string, config: Partial<Config> = {}): void {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'report.md'), formatMarkdown(report, cfg.reportLink));
  fs.writeFileSync(path.join(outDir, 'badge.json'), JSON.stringify(generateBadge(report.result), null, 2) + '\n');
}
