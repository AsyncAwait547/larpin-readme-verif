import { describe, it, expect } from 'vitest';
import {
  computeResult, computeExitCode, buildReport,
  formatTerminal, formatMarkdown, generateBadge,
} from '../../src/modules/report.js';
import { Step, EXIT_CODES } from '../../src/types.js';

function makeStep(status: string, verdict = 'allowed'): Step {
  return {
    id: 1, lines: [1, 3] as [number, number], language: 'bash',
    command: 'echo hello', type: 'run', verdict: verdict as any,
    status: status as any,
    exitCode: status === 'passed' ? 0 : status === 'failed' ? 1 : null,
    durationMs: 100, category: status === 'failed' ? 'unknown' : null,
    hint: status === 'failed' ? 'Something went wrong' : null, excerpt: null,
  };
}

describe('computeResult', () => {
  it('returns passed when all steps pass', () => {
    expect(computeResult([makeStep('passed'), makeStep('passed')])).toBe('passed');
  });
  it('returns failed when any step fails', () => {
    expect(computeResult([makeStep('passed'), makeStep('failed')])).toBe('failed');
  });
  it('returns blocked when only blocked steps exist', () => {
    expect(computeResult([makeStep('blocked', 'blocked')])).toBe('blocked');
  });
});

describe('computeExitCode (Appendix B)', () => {
  it('returns 0 for passed', () => { expect(computeExitCode('passed', [])).toBe(EXIT_CODES.ALL_PASSED); });
  it('returns 1 for failed', () => { expect(computeExitCode('failed', [])).toBe(EXIT_CODES.STEP_FAILED); });
  it('returns 3 for blocked', () => { expect(computeExitCode('blocked', [])).toBe(EXIT_CODES.STEPS_BLOCKED); });
});

describe('formatTerminal (FR-601, NFR-U3)', () => {
  it('includes step status symbols and labels', () => {
    const report = buildReport(
      [makeStep('passed'), makeStep('failed')],
      'README.md', 'ubuntu:24.04', new Date(), 1234
    );
    const output = formatTerminal(report);
    expect(output).toContain('✓');
    expect(output).toContain('✗');
    expect(output).toContain('PASS');
    expect(output).toContain('FAIL');
  });
});

describe('formatMarkdown (FR-603)', () => {
  it('generates valid markdown with table', () => {
    const report = buildReport([makeStep('passed')], 'README.md', 'ubuntu:24.04', new Date(), 1234);
    const md = formatMarkdown(report);
    expect(md).toContain('# README Exam Report');
    expect(md).toContain('| # |');
  });
  it('omits report link when disabled (FR-606)', () => {
    const report = buildReport([], 'README.md', 'ubuntu:24.04', new Date(), 0);
    const md = formatMarkdown(report, false);
    expect(md).not.toContain('Tested by');
  });
});

describe('generateBadge (FR-604)', () => {
  it('returns Shields.io compatible badge', () => {
    const badge = generateBadge('passed') as any;
    expect(badge.schemaVersion).toBe(1);
    expect(badge.label).toBe('README');
    expect(badge.message).toBe('passed');
    expect(badge.color).toBe('brightgreen');
  });
  it('returns red for failed', () => {
    expect((generateBadge('failed') as any).color).toBe('red');
  });
});
