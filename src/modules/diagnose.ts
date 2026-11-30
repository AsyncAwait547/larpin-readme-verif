/**
 * Diagnosis module.
 * FR-501: Assign every failed step one failure category from Appendix A.
 * FR-502: Attach a one-line hint to each failure category.
 * FR-503: Diagnosis uses deterministic rules over exit code and output text only.
 * FR-504: Include a log excerpt of at most 50 lines (set by execute module).
 * NFR-M1: Diagnosis rules stored in data files separate from execution code.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Step, FailureCategory } from '../types.js';

/** A diagnosis rule. */
export interface DiagnosisRule {
  id: string;
  category: FailureCategory;
  outputPattern?: string;
  exitCode?: number;
  hint: string;
}

/** Built-in diagnosis rules. */
const DEFAULT_RULES: DiagnosisRule[] = [
  { id: 'cmd-not-found-127', category: 'command-not-found', exitCode: 127, hint: 'The command was not found. Check that it is installed and on the PATH.' },
  { id: 'cmd-not-found-text', category: 'command-not-found', outputPattern: 'command not found', hint: 'The command was not found. Check that it is installed and on the PATH.' },
  { id: 'cmd-not-found-bash', category: 'command-not-found', outputPattern: 'No such file or directory.*bash', hint: 'The command binary was not found.' },
  { id: 'permission-denied', category: 'permission-denied', outputPattern: '[Pp]ermission denied', hint: 'The operation was denied. The command may need elevated permissions.' },
  { id: 'permission-eacces', category: 'permission-denied', exitCode: 126, hint: 'Permission denied when trying to execute the command.' },
  { id: 'network-dns', category: 'network-error', outputPattern: 'Could not resolve host|Temporary failure in name resolution|getaddrinfo', hint: 'DNS resolution failed. Check network access and the hostname.' },
  { id: 'network-connection', category: 'network-error', outputPattern: 'Connection refused|Connection timed out|Network is unreachable|ETIMEDOUT|ECONNREFUSED', hint: 'Network connection failed. Check that the target host is reachable.' },
  { id: 'network-ssl', category: 'network-error', outputPattern: 'SSL|certificate|TLS', hint: 'SSL/TLS error during network request.' },
  { id: 'file-not-found', category: 'file-not-found', outputPattern: 'No such file or directory', hint: 'A referenced file or directory was not found.' },
  { id: 'missing-prereq-python', category: 'missing-prerequisite', outputPattern: 'ModuleNotFoundError|ImportError|No module named', hint: 'A required Python module is not installed.' },
  { id: 'missing-prereq-node', category: 'missing-prerequisite', outputPattern: 'Cannot find module|MODULE_NOT_FOUND|Cannot find package', hint: 'A required Node.js module is not installed. Run npm install first.' },
  { id: 'missing-prereq-pkg', category: 'missing-prerequisite', outputPattern: 'Unable to locate package|E: Package .* has no installation candidate', hint: 'A system package is not available. Update the package list or install it.' },
  { id: 'version-mismatch', category: 'version-mismatch', outputPattern: 'Unsupported .* version|requires .* version|engine .* is incompatible', hint: 'The installed version of a tool or runtime is not compatible.' },
  { id: 'interactive-timeout', category: 'interactive-prompt', outputPattern: 'Timed out waiting for input|read:.* timed out', hint: 'The command waited for interactive input that was not provided.' },
];

let loadedRules: DiagnosisRule[] | null = null;

/** Load diagnosis rules from data file or use defaults (NFR-M1). */
export function loadDiagnosisRules(customPath?: string): DiagnosisRule[] {
  if (customPath) {
    try {
      const content = fs.readFileSync(customPath, 'utf-8');
      return JSON.parse(content);
    } catch { /* fall through */ }
  }

  try {
    const thisDir = path.dirname(fileURLToPath(import.meta.url));
    const dataPath = path.join(thisDir, '..', 'data', 'diagnosis-rules.json');
    if (fs.existsSync(dataPath)) {
      return JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
    }
  } catch { /* fall through */ }

  return DEFAULT_RULES;
}

/** FR-501 to FR-503: Diagnose a single failed step with deterministic rules. */
export function diagnoseStep(step: Step): Step {
  if (step.status !== 'failed') return step;
  if (step.category) return step; // Already diagnosed (timeout, placeholder).

  const rules = loadedRules ?? loadDiagnosisRules();
  loadedRules = rules;

  const output = step.excerpt ?? '';

  for (const rule of rules) {
    let matches = false;

    if (rule.exitCode !== undefined && step.exitCode === rule.exitCode) {
      matches = true;
    }

    if (rule.outputPattern) {
      const regex = new RegExp(rule.outputPattern, 'i');
      if (regex.test(output)) {
        matches = true;
      }
    }

    if (matches) {
      step.category = rule.category;
      step.hint = rule.hint;
      return step;
    }
  }

  // FR-501: Every failed step gets a category.
  step.category = 'unknown';
  step.hint = 'The step failed but no specific diagnosis rule matched. Check the log excerpt.';
  return step;
}

/** Diagnose all failed steps. */
export function diagnoseAllSteps(steps: Step[]): Step[] {
  for (const step of steps) {
    if (step.status === 'failed') diagnoseStep(step);
  }
  return steps;
}

/** Reset loaded rules (for testing). */
export function resetDiagnosisRules(): void {
  loadedRules = null;
}
