/**
 * Core types for README Exam.
 * Covers all SRS definitions, Appendix A (failure categories),
 * Appendix B (exit codes), Appendix C (report schema), and configuration.
 */

/** Language labels we extract from fenced code blocks (FR-103). */
export const SHELL_LANGUAGES = ['bash', 'sh', 'shell', 'console', 'zsh', ''] as const;
export type ShellLanguage = (typeof SHELL_LANGUAGES)[number];

/** A fenced code block extracted from the README. */
export interface Block {
  /** Language label on the fence (empty string if none). */
  language: string;
  /** Raw content of the code block. */
  content: string;
  /** 1-based start line in the README (FR-104). */
  startLine: number;
  /** 1-based end line in the README (FR-104). */
  endLine: number;
  /** Whether this block was preceded by a skip marker (FR-106). */
  skip: boolean;
}

/** Step type classification (FR-205). */
export type StepType = 'install' | 'run' | 'test' | 'unknown';

/** Safety verdict for a step (FR-301). */
export type Verdict = 'allowed' | 'blocked' | 'confirm';

/** Step execution status. */
export type StepStatus = 'passed' | 'failed' | 'skipped' | 'blocked' | 'not-run';

/** Failure category from Appendix A. */
export type FailureCategory =
  | 'missing-prerequisite'
  | 'command-not-found'
  | 'version-mismatch'
  | 'permission-denied'
  | 'network-error'
  | 'file-not-found'
  | 'timeout'
  | 'interactive-prompt'
  | 'placeholder-value'
  | 'unknown';

/** A planned step derived from a block (Appendix C step object). */
export interface Step {
  id: number;
  lines: [number, number];
  language: string;
  command: string;
  type: StepType;
  verdict: Verdict;
  status: StepStatus;
  exitCode: number | null;
  durationMs: number | null;
  category: FailureCategory | null;
  hint: string | null;
  excerpt: string | null;
}

/** Overall run result (Appendix C). */
export type RunResult = 'passed' | 'failed' | 'blocked' | 'error';

/** The report.json structure (Appendix C). */
export interface Report {
  version: string;
  result: RunResult;
  readme: string;
  startedAt: string;
  durationMs: number;
  image: string;
  steps: Step[];
}

/** Exit codes (Appendix B). */
export const EXIT_CODES = {
  ALL_PASSED: 0,
  STEP_FAILED: 1,
  CONFIG_ERROR: 2,
  STEPS_BLOCKED: 3,
  ENV_ERROR: 4,
} as const;

/** Configuration file schema (FR-804). */
export interface Config {
  image: string;
  timeoutStep: number;
  timeoutTotal: number;
  network: 'on' | 'off';
  skip: number[];
  env: Record<string, string>;
  languages: string[];
  reportLink: boolean;
  allowRoot: boolean;
  continueOnFailure: boolean;
  format: 'terminal' | 'json' | 'markdown';
  outDir: string;
  dryRun: boolean;
  memoryLimit: string;
  cpuLimit: string;
}

/** Default configuration values. */
export const DEFAULT_CONFIG: Config = {
  image: 'ubuntu:24.04',
  timeoutStep: 120,
  timeoutTotal: 900,
  network: 'on',
  skip: [],
  env: {},
  languages: ['bash', 'sh', 'shell', 'console', 'zsh', ''],
  reportLink: true,
  allowRoot: false,
  continueOnFailure: false,
  format: 'terminal',
  outDir: '.',
  dryRun: false,
  memoryLimit: '2g',
  cpuLimit: '2',
};
