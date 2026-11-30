import { describe, it, expect, beforeEach } from 'vitest';
import { diagnoseStep, diagnoseAllSteps, resetDiagnosisRules } from '../../src/modules/diagnose.js';
import { Step } from '../../src/types.js';

function makeFailedStep(exitCode: number | null, excerpt: string): Step {
  return {
    id: 1, lines: [1, 3] as [number, number], language: 'bash', command: 'some command',
    type: 'unknown', verdict: 'allowed', status: 'failed',
    exitCode, durationMs: 100, category: null, hint: null, excerpt,
  };
}

describe('diagnoseStep', () => {
  beforeEach(() => resetDiagnosisRules());

  it('diagnoses command-not-found by exit code 127 (FR-501)', () => {
    const step = makeFailedStep(127, 'bash: foobar: command not found');
    diagnoseStep(step);
    expect(step.category).toBe('command-not-found');
    expect(step.hint).toBeTruthy();
  });

  it('diagnoses permission-denied from output (FR-502)', () => {
    const step = makeFailedStep(1, 'Permission denied');
    diagnoseStep(step);
    expect(step.category).toBe('permission-denied');
  });

  it('diagnoses network errors (FR-503)', () => {
    const step = makeFailedStep(1, 'Could not resolve host: example.com');
    diagnoseStep(step);
    expect(step.category).toBe('network-error');
  });

  it('diagnoses file-not-found', () => {
    const step = makeFailedStep(1, 'No such file or directory');
    diagnoseStep(step);
    expect(step.category).toBe('file-not-found');
  });

  it('diagnoses missing Python module', () => {
    const step = makeFailedStep(1, 'ModuleNotFoundError: No module named "flask"');
    diagnoseStep(step);
    expect(step.category).toBe('missing-prerequisite');
  });

  it('assigns unknown when no rule matches (FR-501)', () => {
    const step = makeFailedStep(42, 'Something went very wrong');
    diagnoseStep(step);
    expect(step.category).toBe('unknown');
    expect(step.hint).toBeTruthy();
  });

  it('does not re-diagnose already categorised steps', () => {
    const step = makeFailedStep(1, 'timeout');
    step.category = 'timeout';
    step.hint = 'Already set';
    diagnoseStep(step);
    expect(step.category).toBe('timeout');
    expect(step.hint).toBe('Already set');
  });

  it('skips non-failed steps', () => {
    const step = makeFailedStep(0, '');
    step.status = 'passed';
    diagnoseStep(step);
    expect(step.category).toBeNull();
  });
});

describe('diagnoseAllSteps', () => {
  beforeEach(() => resetDiagnosisRules());

  it('diagnoses all failed steps', () => {
    const steps = [
      makeFailedStep(127, 'command not found'),
      makeFailedStep(1, 'Permission denied'),
    ];
    diagnoseAllSteps(steps);
    expect(steps[0].category).toBe('command-not-found');
    expect(steps[1].category).toBe('permission-denied');
  });
});
