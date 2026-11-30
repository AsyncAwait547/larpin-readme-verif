/**
 * Configuration module.
 * FR-801: The system works with no configuration file.
 * FR-802: Read optional settings from readme-exam.yml and validate against schema.
 * FR-803: Invalid configuration produces a clear error naming the field, exit code 2.
 * FR-804: Support image, timeouts, network, skip, env, languages.
 * FR-805: Support flag to disable report link line.
 * FR-806: CLI options override configuration values.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { Config, DEFAULT_CONFIG } from '../types.js';

const CONFIG_FILENAME = 'readme-exam.yml';

/** Known config fields for validation. */
const KNOWN_FIELDS = new Set([
  'image', 'timeout-step', 'timeout-total', 'network', 'skip',
  'env', 'languages', 'report-link', 'allow-root', 'continue-on-failure',
  'memory-limit', 'cpu-limit',
]);

/**
 * FR-801 to FR-803: Load and validate configuration.
 */
export function loadConfig(
  targetDir: string,
  configPath?: string
): { config: Config; errors: string[] } {
  const errors: string[] = [];
  let fileConfig: Record<string, any> = {};
  const filePath = configPath ?? path.join(targetDir, CONFIG_FILENAME);

  if (fs.existsSync(filePath)) {
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const parsed = parseYaml(content);

      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        fileConfig = parsed;
      } else if (parsed !== null && parsed !== undefined) {
        errors.push('Configuration file is not a valid YAML object.');
        return { config: { ...DEFAULT_CONFIG }, errors };
      }
    } catch (err: any) {
      errors.push(`Failed to parse ${filePath}: ${err.message}`);
      return { config: { ...DEFAULT_CONFIG }, errors };
    }

    // FR-803: Validate known fields.
    for (const key of Object.keys(fileConfig)) {
      if (!KNOWN_FIELDS.has(key)) {
        errors.push(`Unknown configuration field: "${key}"`);
      }
    }

    // Type validation.
    if (fileConfig.image !== undefined && typeof fileConfig.image !== 'string') {
      errors.push('Field "image" must be a string.');
    }
    if (fileConfig['timeout-step'] !== undefined) {
      const v = fileConfig['timeout-step'];
      if (typeof v !== 'number' || v < 1 || v > 3600) {
        errors.push('Field "timeout-step" must be a number between 1 and 3600.');
      }
    }
    if (fileConfig['timeout-total'] !== undefined) {
      const v = fileConfig['timeout-total'];
      if (typeof v !== 'number' || v < 1 || v > 7200) {
        errors.push('Field "timeout-total" must be a number between 1 and 7200.');
      }
    }
    if (fileConfig.network !== undefined && !['on', 'off'].includes(fileConfig.network)) {
      errors.push('Field "network" must be "on" or "off".');
    }
    if (fileConfig.skip !== undefined) {
      if (!Array.isArray(fileConfig.skip)) {
        errors.push('Field "skip" must be an array of numbers.');
      } else if (fileConfig.skip.some((v: any) => typeof v !== 'number' || v < 1)) {
        errors.push('Field "skip" must contain positive integers.');
      }
    }
    if (fileConfig.env !== undefined && (typeof fileConfig.env !== 'object' || Array.isArray(fileConfig.env))) {
      errors.push('Field "env" must be an object.');
    }

    if (errors.length > 0) {
      return { config: { ...DEFAULT_CONFIG }, errors };
    }
  }

  // FR-801: Merge with defaults.
  const config: Config = {
    ...DEFAULT_CONFIG,
    ...(fileConfig.image && { image: fileConfig.image }),
    ...(fileConfig['timeout-step'] && { timeoutStep: fileConfig['timeout-step'] }),
    ...(fileConfig['timeout-total'] && { timeoutTotal: fileConfig['timeout-total'] }),
    ...(fileConfig.network && { network: fileConfig.network }),
    ...(fileConfig.skip && { skip: fileConfig.skip }),
    ...(fileConfig.env && { env: fileConfig.env }),
    ...(fileConfig.languages && { languages: fileConfig.languages }),
    ...(fileConfig['report-link'] !== undefined && { reportLink: fileConfig['report-link'] }),
    ...(fileConfig['allow-root'] !== undefined && { allowRoot: fileConfig['allow-root'] }),
    ...(fileConfig['continue-on-failure'] !== undefined && { continueOnFailure: fileConfig['continue-on-failure'] }),
    ...(fileConfig['memory-limit'] && { memoryLimit: fileConfig['memory-limit'] }),
    ...(fileConfig['cpu-limit'] && { cpuLimit: fileConfig['cpu-limit'] }),
  };

  return { config, errors: [] };
}

/** FR-806: Override config with CLI options. */
export function mergeCliOptions(config: Config, cliOpts: Partial<Config>): Config {
  return { ...config, ...cliOpts };
}
