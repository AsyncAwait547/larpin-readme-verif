/**
 * Safety module.
 * FR-301: Assign each step a verdict of allowed, blocked, or confirm before execution.
 * FR-302: Block destructive-pattern rules (rm -rf /, mkfs, fdisk, etc.).
 * FR-303: Block curl|bash unless configuration explicitly allows it.
 * FR-304: Treat "confirm" as "blocked" when running non-interactively.
 * FR-305: Report blocked steps as blocked, not as failures.
 * FR-306: Safety rules stored in a human-readable file (NFR-M1).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Step, Verdict } from '../types.js';

/** A safety rule definition. */
export interface SafetyRule {
  id: string;
  description: string;
  pattern: string;
  verdict: 'blocked' | 'confirm';
}

/** Built-in default safety rules (FR-302, FR-303). */
const DEFAULT_RULES: SafetyRule[] = [
  { id: 'rm-rf-root', description: 'Recursive deletion at filesystem root or home', pattern: '\\brm\\s+(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)\\s+(/|~|\\$HOME|/home)', verdict: 'blocked' },
  { id: 'rm-rf-wildcard', description: 'Recursive deletion with wildcard', pattern: '\\brm\\s+(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)\\s+\\*', verdict: 'blocked' },
  { id: 'mkfs', description: 'Disk formatting command', pattern: '\\bmkfs\\b', verdict: 'blocked' },
  { id: 'dd-of-dev', description: 'Direct disk write', pattern: '\\bdd\\b.*\\bof\\s*=\\s*/dev/', verdict: 'blocked' },
  { id: 'fdisk', description: 'Partition manipulation', pattern: '\\bfdisk\\b', verdict: 'blocked' },
  { id: 'chmod-777-recursive', description: 'Recursive permissive chmod', pattern: '\\bchmod\\s+(-[a-zA-Z]*R|--recursive)\\s+777\\b', verdict: 'blocked' },
  { id: 'sudo', description: 'Privilege escalation with sudo', pattern: '\\bsudo\\b', verdict: 'confirm' },
  { id: 'su-root', description: 'Switch to root user', pattern: '\\bsu\\s+(root|-\\s*$)', verdict: 'blocked' },
  { id: 'curl-pipe-sh', description: 'Piping downloaded content into shell', pattern: '\\b(curl|wget)\\b.*\\|\\s*(bash|sh|zsh)', verdict: 'blocked' },
  { id: 'eval-curl', description: 'Eval of downloaded content', pattern: '\\beval\\b.*\\$\\((curl|wget)', verdict: 'blocked' },
  { id: 'shutdown', description: 'System shutdown or reboot', pattern: '\\b(shutdown|reboot|poweroff|halt|init\\s+[06])\\b', verdict: 'blocked' },
  { id: 'systemctl-critical', description: 'Stopping critical system services', pattern: '\\bsystemctl\\s+(stop|disable)\\s+(docker|ssh|sshd|networking|systemd)', verdict: 'blocked' },
];

let loadedRules: SafetyRule[] | null = null;

/**
 * Load safety rules from a data file, falling back to built-in defaults.
 * FR-306 / NFR-M1: Rules are stored in a documented, human-readable file.
 */
export function loadSafetyRules(customPath?: string): SafetyRule[] {
  if (customPath) {
    try {
      const content = fs.readFileSync(customPath, 'utf-8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) return parsed;
    } catch { /* fall through */ }
  }

  try {
    const thisDir = path.dirname(fileURLToPath(import.meta.url));
    const dataPath = path.join(thisDir, '..', 'data', 'safety-rules.json');
    if (fs.existsSync(dataPath)) {
      return JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
    }
  } catch { /* fall through */ }

  return DEFAULT_RULES;
}

/**
 * FR-301 to FR-305: Apply safety rules to all steps.
 */
export function applySafetyRules(
  steps: Step[],
  options: {
    interactive?: boolean;
    allowCurlPipe?: boolean;
    customRulesPath?: string;
  } = {}
): Step[] {
  const rules = loadedRules ?? loadSafetyRules(options.customRulesPath);
  loadedRules = rules;

  for (const step of steps) {
    // Skip already-classified steps (placeholder, interactive).
    if (step.status === 'skipped') continue;

    let matched = false;

    for (const rule of rules) {
      if (rule.id === 'curl-pipe-sh' && options.allowCurlPipe) continue;

      const regex = new RegExp(rule.pattern, 'i');
      if (regex.test(step.command)) {
        let verdict: Verdict = rule.verdict;

        // FR-304: Treat "confirm" as "blocked" in non-interactive mode.
        if (verdict === 'confirm' && !options.interactive) {
          verdict = 'blocked';
        }

        step.verdict = verdict;
        if (verdict === 'blocked') {
          step.status = 'blocked';
        }

        matched = true;
        break;
      }
    }

    if (!matched) {
      step.verdict = 'allowed';
    }
  }

  return steps;
}

/** Reset loaded rules (for testing). */
export function resetRules(): void {
  loadedRules = null;
}
