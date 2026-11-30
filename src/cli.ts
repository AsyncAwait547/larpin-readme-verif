#!/usr/bin/env node
/**
 * README Exam CLI entry point.
 * Section 3.1: Command-line interface.
 * NFR-U1: First-time user can run with a single command and no configuration.
 */
import { Command } from 'commander';
import { run } from './index.js';
import { Config, EXIT_CODES } from './types.js';

const program = new Command();

program
  .name('readme-exam')
  .description('Test your README by running its shell commands in a container')
  .version('0.1.0')
  .argument('[path]', 'Directory containing the README (default: current directory)', '.')
  .option('--config <file>', 'Path to configuration file')
  .option('--image <name>', 'Container image to use')
  .option('--timeout-step <seconds>', 'Per-step timeout in seconds', parseInt)
  .option('--timeout-total <seconds>', 'Total run timeout in seconds', parseInt)
  .option('--network <mode>', 'Network access: on or off')
  .option('--format <format>', 'Output format: terminal, json, or markdown')
  .option('--out <directory>', 'Output directory for report files')
  .option('--allow-root', 'Allow running as root in the container')
  .option('--dry-run', 'Parse and plan without executing')
  .option('--continue-on-failure', 'Continue after a step fails')
  .action(async (targetPath: string, opts: any) => {
    const cliOptions: Partial<Config> = {};

    if (opts.image) cliOptions.image = opts.image;
    if (opts.timeoutStep) cliOptions.timeoutStep = opts.timeoutStep;
    if (opts.timeoutTotal) cliOptions.timeoutTotal = opts.timeoutTotal;
    if (opts.network) cliOptions.network = opts.network;
    if (opts.format) cliOptions.format = opts.format;
    if (opts.out) cliOptions.outDir = opts.out;
    if (opts.allowRoot) cliOptions.allowRoot = true;
    if (opts.dryRun) cliOptions.dryRun = true;
    if (opts.continueOnFailure) cliOptions.continueOnFailure = true;

    try {
      const { exitCode } = await run({
        targetDir: targetPath,
        configPath: opts.config,
        cliOptions,
      });
      process.exit(exitCode);
    } catch (err: any) {
      // NFR-U2: State what happened and what to do next.
      console.error(`✗ Unexpected error: ${err.message}`);
      console.error('  If this persists, please file an issue.');
      process.exit(EXIT_CODES.ENV_ERROR);
    }
  });

program.parse();
