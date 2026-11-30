/**
 * GitHub Action entry point.
 * FR-701: Expose inputs and outputs listed in section 3.1.
 * FR-702: Write Markdown report to workflow step summary.
 * FR-703: Fail the workflow step based on fail-on input.
 * FR-704: Same execution code path as the CLI.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { run } from './index.js';
import { formatMarkdown } from './modules/report.js';
import { Config } from './types.js';

function getInput(name: string): string {
  return process.env[`INPUT_${name.toUpperCase().replace(/-/g, '_')}`] ?? '';
}

function setOutput(name: string, value: string): void {
  const filePath = process.env.GITHUB_OUTPUT;
  if (filePath) fs.appendFileSync(filePath, `${name}=${value}\n`);
}

function setFailed(message: string): void {
  console.error(`::error::${message}`);
  process.exitCode = 1;
}

function writeSummary(markdown: string): void {
  const filePath = process.env.GITHUB_STEP_SUMMARY;
  if (filePath) fs.appendFileSync(filePath, markdown);
}

async function main(): Promise<void> {
  const targetPath = getInput('path') || '.';
  const configPath = getInput('config') || undefined;
  const failOn = getInput('fail-on') || 'failed';

  const cliOptions: Partial<Config> = {};
  const image = getInput('image');
  if (image) cliOptions.image = image;
  const timeoutStep = getInput('timeout-step');
  if (timeoutStep) cliOptions.timeoutStep = parseInt(timeoutStep, 10);
  const timeoutTotal = getInput('timeout-total');
  if (timeoutTotal) cliOptions.timeoutTotal = parseInt(timeoutTotal, 10);
  const network = getInput('network');
  if (network) cliOptions.network = network as 'on' | 'off';

  try {
    const { report } = await run({ targetDir: targetPath, configPath, cliOptions });

    setOutput('result', report.result);
    setOutput('report-path', path.resolve(cliOptions.outDir ?? '.', 'report.json'));

    const failedStep = report.steps.find((s) => s.status === 'failed');
    if (failedStep) setOutput('failed-step', String(failedStep.id));

    // FR-702: Write step summary.
    writeSummary(formatMarkdown(report));

    // FR-703: Fail based on fail-on input.
    const shouldFail =
      (failOn === 'failed' && (report.result === 'failed' || report.result === 'error')) ||
      (failOn === 'blocked' && (report.result === 'failed' || report.result === 'error' || report.result === 'blocked')) ||
      (failOn === 'any' && report.result !== 'passed');

    if (shouldFail) setFailed(`README Exam: ${report.result}`);
  } catch (err: any) {
    setFailed(`README Exam failed: ${err.message}`);
  }
}

main();
