import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { run } from '../../src/index.js';

interface ExpectedStep {
  id: number;
  verdict?: string;
  expectedStatus?: string;
  category?: string | null;
  type?: string;
}

interface ExpectedResults {
  expectedResult: string;
  steps: ExpectedStep[];
}

describe('4.1 Test Corpus & AT-7 Acceptance Tests (30+ READMEs)', () => {
  const corpusDir = path.resolve(__dirname, '../corpus');
  const caseDirs = fs
    .readdirSync(corpusDir)
    .filter((d) => fs.statSync(path.join(corpusDir, d)).isDirectory())
    .sort();

  it('contains at least 30 test corpus cases (Section 4.1)', () => {
    expect(caseDirs.length).toBeGreaterThanOrEqual(30);
  });

  // AT-7: Run on the corpus; at least 90% of steps are classified and executed or skipped as expected
  it('executes AT-7: achieves at least 90% step compliance across the corpus', async () => {
    let totalStepsChecked = 0;
    let matchingSteps = 0;

    for (const dirName of caseDirs) {
      const fullDir = path.join(corpusDir, dirName);
      const expectedFile = path.join(fullDir, 'expected-results.json');
      if (!fs.existsSync(expectedFile)) continue;

      const expected: ExpectedResults = JSON.parse(
        fs.readFileSync(expectedFile, 'utf-8')
      );

      // Run dry-run mode over the fixture
      const { report } = await run({
        targetDir: fullDir,
        cliOptions: { dryRun: true },
      });

      // Verify overall result
      expect(report.result).toBe(expected.expectedResult);

      // Verify individual steps
      for (const expectedStep of expected.steps) {
        totalStepsChecked++;
        const actualStep = report.steps.find((s) => s.id === expectedStep.id);
        if (!actualStep) continue;

        let stepMatches = true;
        if (expectedStep.verdict && actualStep.verdict !== expectedStep.verdict) {
          stepMatches = false;
        }
        if (
          expectedStep.expectedStatus &&
          actualStep.status !== expectedStep.expectedStatus
        ) {
          stepMatches = false;
        }
        if (
          expectedStep.category !== undefined &&
          actualStep.category !== expectedStep.category
        ) {
          stepMatches = false;
        }
        if (expectedStep.type && actualStep.type !== expectedStep.type) {
          stepMatches = false;
        }

        if (stepMatches) {
          matchingSteps++;
        }
      }
    }

    expect(totalStepsChecked).toBeGreaterThan(0);
    const passRate = (matchingSteps / totalStepsChecked) * 100;
    expect(passRate).toBeGreaterThanOrEqual(90);
  });
});
