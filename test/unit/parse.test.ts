import { describe, it, expect } from 'vitest';
import { findReadme, parseReadme } from '../../src/modules/parse.js';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

describe('findReadme', () => {
  it('finds README.md case-insensitively (FR-101)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'readme-exam-'));
    fs.writeFileSync(path.join(dir, 'readme.md'), '# Hello');
    expect(findReadme(dir)).toContain('readme.md');
    fs.rmSync(dir, { recursive: true });
  });

  it('finds README.markdown', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'readme-exam-'));
    fs.writeFileSync(path.join(dir, 'README.markdown'), '# Hello');
    expect(findReadme(dir)).toContain('README.markdown');
    fs.rmSync(dir, { recursive: true });
  });

  it('finds extensionless README', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'readme-exam-'));
    fs.writeFileSync(path.join(dir, 'README'), '# Hello');
    expect(findReadme(dir)).toContain('README');
    fs.rmSync(dir, { recursive: true });
  });

  it('returns null when no README exists (FR-107)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'readme-exam-'));
    expect(findReadme(dir)).toBeNull();
    fs.rmSync(dir, { recursive: true });
  });

  it('returns null for non-existent directory', () => {
    expect(findReadme('/nonexistent/path')).toBeNull();
  });
});

describe('parseReadme', () => {
  it('extracts bash fenced code blocks (FR-103)', () => {
    const md = '# Setup\n\n```bash\nnpm install\n```\n';
    const blocks = parseReadme(md);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].language).toBe('bash');
    expect(blocks[0].content).toBe('npm install');
  });

  it('extracts sh code blocks', () => {
    const md = '```sh\necho hello\n```\n';
    const blocks = parseReadme(md);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].language).toBe('sh');
  });

  it('extracts unlabelled code blocks (FR-103)', () => {
    const md = '```\nls -la\n```\n';
    const blocks = parseReadme(md);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].language).toBe('');
  });

  it('ignores non-shell code blocks', () => {
    const md = '```python\nprint("hi")\n```\n';
    const blocks = parseReadme(md);
    expect(blocks).toHaveLength(0);
  });

  it('records start and end line numbers (FR-104)', () => {
    const md = 'text\n\n```bash\nnpm install\nnpm test\n```\n';
    const blocks = parseReadme(md);
    expect(blocks[0].startLine).toBe(3);
    expect(blocks[0].endLine).toBe(6);
  });

  it('marks blocks preceded by skip comment (FR-106)', () => {
    const md = '<!-- readme-exam: skip -->\n```bash\nrm -rf /\n```\n';
    const blocks = parseReadme(md);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].skip).toBe(true);
  });

  it('extracts multiple blocks in order', () => {
    const md = '```bash\nstep1\n```\n\ntext\n\n```bash\nstep2\n```\n';
    const blocks = parseReadme(md);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].content).toBe('step1');
    expect(blocks[1].content).toBe('step2');
  });
});
