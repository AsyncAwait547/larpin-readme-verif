/**
 * Planning module.
 * FR-201: Order steps by position in the README.
 * FR-202: Remove leading dollar-sign prompts from console blocks.
 * FR-203: Join lines ending in backslash with the following line.
 * FR-204: Remove output lines from console blocks.
 * FR-205: Classify each step as install, run, test, or unknown using keyword rules.
 * FR-206: Detect placeholders and mark steps skipped with placeholder-value.
 * FR-207: Detect interactive commands and mark them skipped with interactive-prompt.
 */
import { Block, Step, StepType } from '../types.js';

/** Patterns that indicate a placeholder value (FR-206). */
const PLACEHOLDER_PATTERNS = [
  /<[A-Z_-]+>/,
  /\{[A-Z_-]+\}/,
  /\b[A-Z][A-Z_]{2,}\b/,
  /your[_-]?\w+/i,
];

/** Commands known to wait for interactive input (FR-207). */
const INTERACTIVE_COMMANDS = [
  /^read\b/,
  /\bsudo\b.*-S/,
  /\bpasswd\b/,
  /\bssh\b/,
  /\bmysql\b(?!.*<)/,
  /\bpsql\b(?!.*<)/,
  /\bnano\b/,
  /\bvim?\b/,
  /\bless\b/,
  /\bmore\b/,
  /\btop\b$/,
  /\bhtop\b$/,
];

/** Keyword rules for step type classification (FR-205). */
const TYPE_RULES: Array<{ pattern: RegExp; type: StepType }> = [
  { pattern: /\b(npm|yarn|pnpm|pip|apt|apt-get|brew|cargo|gem|go)\s+(install|add|i)\b/, type: 'install' },
  { pattern: /\b(npm|yarn|pnpm)\s+ci\b/, type: 'install' },
  { pattern: /\bcurl\b.*\|\s*(bash|sh)\b/, type: 'install' },
  { pattern: /\bwget\b.*\|\s*(bash|sh)\b/, type: 'install' },
  { pattern: /\bgit\s+clone\b/, type: 'install' },
  { pattern: /\bmake\s+install\b/, type: 'install' },
  { pattern: /\b(npm|yarn|pnpm)\s+test\b/, type: 'test' },
  { pattern: /\bpytest\b/, type: 'test' },
  { pattern: /\bgo\s+test\b/, type: 'test' },
  { pattern: /\bcargo\s+test\b/, type: 'test' },
  { pattern: /\bmake\s+test\b/, type: 'test' },
  { pattern: /\bvitest\b/, type: 'test' },
  { pattern: /\bjest\b/, type: 'test' },
  { pattern: /\bmocha\b/, type: 'test' },
];

/** FR-202: Remove leading dollar-sign prompts. */
function stripPrompt(line: string): string {
  return line.replace(/^\s*\$\s?/, '');
}

/** FR-203: Join backslash-continued lines. */
function joinContinuations(lines: string[]): string[] {
  const result: string[] = [];
  let buffer = '';
  for (const line of lines) {
    if (line.endsWith('\\')) {
      buffer += line.slice(0, -1) + ' ';
    } else {
      buffer += line;
      result.push(buffer);
      buffer = '';
    }
  }
  if (buffer) result.push(buffer);
  return result;
}

/** FR-204: Remove output lines from console blocks. */
function removeOutputLines(lines: string[], isConsole: boolean): string[] {
  if (!isConsole) return lines;
  return lines.filter((line) => {
    const trimmed = line.trimStart();
    return trimmed.startsWith('$') || trimmed === '';
  });
}

/** FR-206: Detect placeholders in a command. */
export function hasPlaceholder(command: string): boolean {
  return PLACEHOLDER_PATTERNS.some((p) => p.test(command));
}

/** FR-207: Detect commands that wait for interactive input. */
export function isInteractive(command: string): boolean {
  return INTERACTIVE_COMMANDS.some((p) => p.test(command));
}

/** FR-205: Classify a step's type based on keyword rules. */
export function classifyType(command: string): StepType {
  for (const rule of TYPE_RULES) {
    if (rule.pattern.test(command)) return rule.type;
  }
  if (/\b(node|python|go\s+run|cargo\s+run|npm\s+(start|run)|make)\b/.test(command)) {
    return 'run';
  }
  return 'unknown';
}

/** Normalise a code block into command lines. */
function normaliseBlock(block: Block): string[] {
  const isConsole = block.language === 'console';
  let lines = block.content.split('\n');
  lines = removeOutputLines(lines, isConsole);
  if (isConsole) {
    lines = lines.map(stripPrompt);
  }
  lines = joinContinuations(lines);
  lines = lines.filter((l) => l.trim().length > 0);
  return lines;
}

/**
 * FR-201: Build an ordered execution plan from parsed blocks.
 */
export function buildPlan(blocks: Block[], skipIds: number[] = []): Step[] {
  const steps: Step[] = [];
  let stepId = 1;

  for (const block of blocks) {
    if (block.skip) { stepId++; continue; }
    if (skipIds.includes(stepId)) { stepId++; continue; }

    const commands = normaliseBlock(block);
    const command = commands.join(' && ');
    if (command.trim().length === 0) { stepId++; continue; }

    const step: Step = {
      id: stepId,
      lines: [block.startLine, block.endLine],
      language: block.language,
      command,
      type: classifyType(command),
      verdict: 'allowed',
      status: 'not-run',
      exitCode: null,
      durationMs: null,
      category: null,
      hint: null,
      excerpt: null,
    };

    // FR-206: Detect placeholders.
    if (hasPlaceholder(command)) {
      step.status = 'skipped';
      step.category = 'placeholder-value';
      step.hint = 'This command contains a placeholder value that must be replaced before running.';
      step.verdict = 'blocked';
    }

    // FR-207: Detect interactive commands.
    if (step.status !== 'skipped' && isInteractive(command)) {
      step.status = 'skipped';
      step.category = 'interactive-prompt';
      step.hint = 'This command waits for interactive input and cannot be run automatically.';
      step.verdict = 'blocked';
    }

    steps.push(step);
    stepId++;
  }

  return steps;
}
