import { describe, it, expect } from 'vitest';
import { loadConfig, mergeCliOptions } from '../../src/modules/config.js';
import { DEFAULT_CONFIG } from '../../src/types.js';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

describe('loadConfig', () => {
  it('returns defaults when no config file exists (FR-801)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'readme-exam-'));
    const { config, errors } = loadConfig(dir);
    expect(errors).toHaveLength(0);
    expect(config.image).toBe(DEFAULT_CONFIG.image);
    expect(config.timeoutStep).toBe(DEFAULT_CONFIG.timeoutStep);
    fs.rmSync(dir, { recursive: true });
  });

  it('reads from readme-exam.yml (FR-802)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'readme-exam-'));
    fs.writeFileSync(path.join(dir, 'readme-exam.yml'), 'image: node:20\ntimeout-step: 60\n');
    const { config, errors } = loadConfig(dir);
    expect(errors).toHaveLength(0);
    expect(config.image).toBe('node:20');
    expect(config.timeoutStep).toBe(60);
    fs.rmSync(dir, { recursive: true });
  });

  it('reports errors for unknown fields (FR-803)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'readme-exam-'));
    fs.writeFileSync(path.join(dir, 'readme-exam.yml'), 'foobar: baz\n');
    const { errors } = loadConfig(dir);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]).toContain('foobar');
    fs.rmSync(dir, { recursive: true });
  });

  it('validates timeout-step range', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'readme-exam-'));
    fs.writeFileSync(path.join(dir, 'readme-exam.yml'), 'timeout-step: -1\n');
    const { errors } = loadConfig(dir);
    expect(errors.length).toBeGreaterThan(0);
    fs.rmSync(dir, { recursive: true });
  });
});

describe('mergeCliOptions (FR-806)', () => {
  it('overrides config with CLI options', () => {
    const merged = mergeCliOptions({ ...DEFAULT_CONFIG }, { image: 'alpine:3.19', dryRun: true });
    expect(merged.image).toBe('alpine:3.19');
    expect(merged.dryRun).toBe(true);
    expect(merged.timeoutStep).toBe(DEFAULT_CONFIG.timeoutStep);
  });
});
