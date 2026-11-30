import { describe, it, expect, beforeEach } from 'vitest';
import { applySafetyRules, resetRules } from '../../src/modules/safety.js';
import { Step } from '../../src/types.js';

function makeStep(command: string, overrides: Partial<Step> = {}): Step {
  return {
    id: 1, lines: [1, 3] as [number, number], language: 'bash', command,
    type: 'unknown', verdict: 'allowed', status: 'not-run',
    exitCode: null, durationMs: null, category: null, hint: null, excerpt: null,
    ...overrides,
  };
}

describe('applySafetyRules', () => {
  beforeEach(() => resetRules());

  it('blocks rm -rf / (FR-302)', () => {
    const steps = [makeStep('rm -rf /')];
    applySafetyRules(steps);
    expect(steps[0].verdict).toBe('blocked');
    expect(steps[0].status).toBe('blocked');
  });

  it('blocks rm -rf ~ (FR-302)', () => {
    const steps = [makeStep('rm -rf ~')];
    applySafetyRules(steps);
    expect(steps[0].verdict).toBe('blocked');
  });

  it('blocks mkfs (FR-302)', () => {
    const steps = [makeStep('mkfs.ext4 /dev/sda1')];
    applySafetyRules(steps);
    expect(steps[0].verdict).toBe('blocked');
  });

  it('blocks curl | bash (FR-303)', () => {
    const steps = [makeStep('curl -sSL https://example.com/install.sh | bash')];
    applySafetyRules(steps);
    expect(steps[0].verdict).toBe('blocked');
  });

  it('allows curl | bash when explicitly permitted', () => {
    const steps = [makeStep('curl -sSL https://example.com/install.sh | bash')];
    applySafetyRules(steps, { allowCurlPipe: true });
    expect(steps[0].verdict).not.toBe('blocked');
  });

  it('treats sudo as blocked in non-interactive mode (FR-304)', () => {
    const steps = [makeStep('sudo apt install git')];
    applySafetyRules(steps, { interactive: false });
    expect(steps[0].verdict).toBe('blocked');
  });

  it('allows safe commands', () => {
    const steps = [makeStep('npm install')];
    applySafetyRules(steps);
    expect(steps[0].verdict).toBe('allowed');
  });

  it('blocks shutdown', () => {
    const steps = [makeStep('shutdown -h now')];
    applySafetyRules(steps);
    expect(steps[0].verdict).toBe('blocked');
  });

  it('skips already-classified steps', () => {
    const steps = [makeStep('dangerous', { status: 'skipped', category: 'placeholder-value' })];
    applySafetyRules(steps);
    expect(steps[0].status).toBe('skipped');
  });
});
