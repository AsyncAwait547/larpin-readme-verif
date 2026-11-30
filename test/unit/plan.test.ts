import { describe, it, expect } from 'vitest';
import { buildPlan, hasPlaceholder, isInteractive, classifyType } from '../../src/modules/plan.js';
import { Block } from '../../src/types.js';

function makeBlock(content: string, language = 'bash', opts: Partial<Block> = {}): Block {
  return { language, content, startLine: 1, endLine: 3, skip: false, ...opts };
}

describe('buildPlan', () => {
  it('orders steps by position (FR-201)', () => {
    const blocks = [
      makeBlock('step1', 'bash', { startLine: 1, endLine: 3 }),
      makeBlock('step2', 'bash', { startLine: 5, endLine: 7 }),
    ];
    const steps = buildPlan(blocks);
    expect(steps).toHaveLength(2);
    expect(steps[0].id).toBe(1);
    expect(steps[1].id).toBe(2);
  });

  it('strips dollar prompts from console blocks (FR-202)', () => {
    const blocks = [makeBlock('$ npm install\n$ npm test', 'console')];
    const steps = buildPlan(blocks);
    expect(steps[0].command).toBe('npm install && npm test');
  });

  it('joins backslash-continued lines (FR-203)', () => {
    const blocks = [makeBlock('echo hello \\\n  world', 'bash')];
    const steps = buildPlan(blocks);
    expect(steps[0].command).toBe('echo hello   world');
  });

  it('removes output lines from console blocks (FR-204)', () => {
    const blocks = [makeBlock('$ echo hello\nhello\n$ echo world', 'console')];
    const steps = buildPlan(blocks);
    expect(steps[0].command).toBe('echo hello && echo world');
  });

  it('skips blocks marked with skip (FR-106)', () => {
    const blocks = [makeBlock('dangerous', 'bash', { skip: true })];
    const steps = buildPlan(blocks);
    expect(steps).toHaveLength(0);
  });

  it('skips blocks by config skip IDs (FR-804)', () => {
    const blocks = [makeBlock('step1'), makeBlock('step2'), makeBlock('step3')];
    const steps = buildPlan(blocks, [2]);
    expect(steps).toHaveLength(2);
    expect(steps[0].command).toBe('step1');
    expect(steps[1].command).toBe('step3');
  });

  it('detects placeholders (FR-206)', () => {
    const blocks = [makeBlock('export API_KEY=<YOUR_API_KEY>')];
    const steps = buildPlan(blocks);
    expect(steps[0].status).toBe('skipped');
    expect(steps[0].category).toBe('placeholder-value');
  });

  it('detects interactive commands (FR-207)', () => {
    const blocks = [makeBlock('read -p "Enter name: " name')];
    const steps = buildPlan(blocks);
    expect(steps[0].status).toBe('skipped');
    expect(steps[0].category).toBe('interactive-prompt');
  });
});

describe('hasPlaceholder', () => {
  it('detects angle-bracket placeholders', () => {
    expect(hasPlaceholder('curl -H "Authorization: <TOKEN>"')).toBe(true);
  });
  it('detects ALL_CAPS placeholders', () => {
    expect(hasPlaceholder('export DATABASE_URL=YOUR_DATABASE_URL')).toBe(true);
  });
  it('does not flag normal commands', () => {
    expect(hasPlaceholder('npm install')).toBe(false);
  });
});

describe('isInteractive', () => {
  it('flags read command', () => { expect(isInteractive('read -p "Enter:" val')).toBe(true); });
  it('flags vim', () => { expect(isInteractive('vim file.txt')).toBe(true); });
  it('does not flag echo', () => { expect(isInteractive('echo hello')).toBe(false); });
});

describe('classifyType', () => {
  it('classifies npm install (FR-205)', () => { expect(classifyType('npm install')).toBe('install'); });
  it('classifies npm test', () => { expect(classifyType('npm test')).toBe('test'); });
  it('classifies pytest', () => { expect(classifyType('pytest tests/')).toBe('test'); });
  it('classifies npm start as run', () => { expect(classifyType('npm start')).toBe('run'); });
  it('returns unknown for plain echo', () => { expect(classifyType('echo hello')).toBe('unknown'); });
});
