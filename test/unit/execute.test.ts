import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as child_process from 'node:child_process';
import {
  createContainer,
  executeStep,
  removeContainer,
  setupCleanup,
  getActiveContainer,
  checkDocker,
} from '../../src/modules/execute.js';
import { Step, Config, DEFAULT_CONFIG } from '../../src/types.js';

describe('execute module - container isolation & security (NFR-S3, NFR-R1, FR-408 to FR-412)', () => {
  let execSyncMock: any;
  let spawnMock: any;

  beforeEach(() => {
    vi.restoreAllMocks();
    execSyncMock = vi.spyOn(child_process, 'execSync').mockReturnValue(Buffer.from('ok') as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('enforces memory (2GB) and CPU (2) limits by default (FR-408, NFR-S3)', () => {
    createContainer('/fake/repo', DEFAULT_CONFIG);

    expect(execSyncMock).toHaveBeenCalled();
    const calls = execSyncMock.mock.calls.map((c: any) => c[0] as string);
    const createCall = calls.find((cmd: string) => cmd.startsWith('docker create'));

    expect(createCall).toBeDefined();
    expect(createCall).toContain('--memory 2g');
    expect(createCall).toContain('--cpus 2');
  });

  it('runs as a non-root user by default (FR-409, NFR-S3)', () => {
    createContainer('/fake/repo', { ...DEFAULT_CONFIG, allowRoot: false });

    const calls = execSyncMock.mock.calls.map((c: any) => c[0] as string);
    const createCall = calls.find((cmd: string) => cmd.startsWith('docker create'));

    expect(createCall).toBeDefined();
    expect(createCall).toContain('--user 1000:1000');
  });

  it('omits non-root flag when allowRoot is explicitly true', () => {
    createContainer('/fake/repo', { ...DEFAULT_CONFIG, allowRoot: true });

    const calls = execSyncMock.mock.calls.map((c: any) => c[0] as string);
    const createCall = calls.find((cmd: string) => cmd.startsWith('docker create'));

    expect(createCall).toBeDefined();
    expect(createCall).not.toContain('--user 1000:1000');
  });

  it('never mounts docker socket and never starts privileged (FR-410, NFR-S3)', () => {
    createContainer('/fake/repo', DEFAULT_CONFIG);

    const calls = execSyncMock.mock.calls.map((c: any) => c[0] as string);
    const createCall = calls.find((cmd: string) => cmd.startsWith('docker create'));

    expect(createCall).toBeDefined();
    expect(createCall).not.toContain('--privileged');
    expect(createCall).not.toContain('docker.sock');
    expect(createCall).toContain('--security-opt no-new-privileges');
  });

  it('copies repository into container and does not use host bind mounts (FR-402, NFR-S3)', () => {
    createContainer('/fake/repo', DEFAULT_CONFIG);

    const calls = execSyncMock.mock.calls.map((c: any) => c[0] as string);
    const createCall = calls.find((cmd: string) => cmd.startsWith('docker create'));
    const cpCall = calls.find((cmd: string) => cmd.startsWith('docker cp'));

    // Verify no -v or --volume or --mount in docker create
    expect(createCall).not.toMatch(/\s(-v|--volume|--mount)\b/);

    // Verify docker cp was used instead
    expect(cpCall).toBeDefined();
    expect(cpCall).toContain(':/workspace');
  });

  it('supports disabling container network access (FR-412)', () => {
    createContainer('/fake/repo', { ...DEFAULT_CONFIG, network: 'off' });

    const calls = execSyncMock.mock.calls.map((c: any) => c[0] as string);
    const createCall = calls.find((cmd: string) => cmd.startsWith('docker create'));

    expect(createCall).toBeDefined();
    expect(createCall).toContain('--network none');
  });

  it('passes configured environment variables only (FR-411)', () => {
    createContainer('/fake/repo', { ...DEFAULT_CONFIG, env: { FOO: 'bar', BAZ: '123' } });

    const calls = execSyncMock.mock.calls.map((c: any) => c[0] as string);
    const createCall = calls.find((cmd: string) => cmd.startsWith('docker create'));

    expect(createCall).toBeDefined();
    expect(createCall).toContain('-e FOO=bar');
    expect(createCall).toContain('-e BAZ=123');
  });

  it('removes container on cleanup (FR-401, NFR-R1)', () => {
    removeContainer('test-container-xyz');

    const calls = execSyncMock.mock.calls.map((c: any) => c[0] as string);
    const rmCall = calls.find((cmd: string) => cmd.includes('docker rm -f test-container-xyz'));

    expect(rmCall).toBeDefined();
  });

  it('registers signal listeners for cleanup on SIGINT and SIGTERM (NFR-R1)', () => {
    const onSpy = vi.spyOn(process, 'on');
    setupCleanup();

    const registeredSignals = onSpy.mock.calls.map((call) => call[0]);
    expect(registeredSignals).toContain('SIGINT');
    expect(registeredSignals).toContain('SIGTERM');
    expect(registeredSignals).toContain('exit');
  });
});
