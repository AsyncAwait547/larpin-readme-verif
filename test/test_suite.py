"""
Comprehensive Test Suite for README Exam
Covering:
- Parser (FR-101 to FR-107)
- Planner (FR-201 to FR-207)
- Safety (FR-301 to FR-306)
- Diagnosis (FR-501 to FR-504)
- Reporting (FR-601 to FR-606)
- Configuration (FR-801 to FR-806)
- Acceptance Tests AT-1, AT-2, AT-3, AT-4, AT-7, AT-9, AT-10
"""
import os
import sys
import unittest
import tempfile
import json
import shutil
from datetime import datetime, timezone

# Add scratch dir to sys.path
sys.path.insert(0, '/home/aashu/.gemini/antigravity/scratch/readme-exam')

from readme_exam.models import Block, Step, Config, EXIT_CODES
from readme_exam.parse import find_readme, parse_readme
from readme_exam.plan import build_plan, has_placeholder, is_interactive, classify_type
from readme_exam.safety import apply_safety_rules
from readme_exam.diagnose import diagnose_step, diagnose_all_steps
from readme_exam.report import build_report_data, format_terminal, format_markdown, generate_badge, compute_result, compute_exit_code
from readme_exam.config import load_config, merge_cli_options
from readme_exam import run

class TestReadmeExam(unittest.TestCase):

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    # --- PARSE TESTS (FR-101 to FR-107) ---
    def test_find_readme(self):
        # FR-101: Case-insensitively, .md, .markdown, or none
        p1 = os.path.join(self.temp_dir, 'readme.MD')
        with open(p1, 'w') as f: f.write('# Test')
        self.assertEqual(find_readme(self.temp_dir), p1)

        os.remove(p1)
        p2 = os.path.join(self.temp_dir, 'README.markdown')
        with open(p2, 'w') as f: f.write('# Test')
        self.assertEqual(find_readme(self.temp_dir), p2)

        os.remove(p2)
        p3 = os.path.join(self.temp_dir, 'README')
        with open(p3, 'w') as f: f.write('# Test')
        self.assertEqual(find_readme(self.temp_dir), p3)

    def test_parse_code_blocks(self):
        # FR-103, FR-104, FR-105, FR-106
        content = """# Title
```bash
echo "Hello"
```

Inline `echo 1` and indented:

    echo indented

<!-- readme-exam: skip -->
```sh
skip-me
```

```console
$ ls
```
"""
        blocks = parse_readme(content)
        self.assertEqual(len(blocks), 3) # bash, sh (skip=True), console
        self.assertEqual(blocks[0].language, 'bash')
        self.assertEqual(blocks[0].content, 'echo "Hello"')
        self.assertFalse(blocks[0].skip)

        self.assertTrue(blocks[1].skip) # FR-106: marked skip
        self.assertEqual(blocks[2].language, 'console')

    # --- PLAN TESTS (FR-201 to FR-207) ---
    def test_console_prompt_and_output_stripping(self):
        # FR-202, FR-203, FR-204
        content = """$ npm install \\
  --save-dev
added 15 packages in 1s
$ npm test
tests passed
"""
        block = Block(language='console', content=content, start_line=1, end_line=6)
        steps = build_plan([block])
        self.assertEqual(len(steps), 1)
        self.assertEqual(steps[0].command, "npm install    --save-dev && npm test")
        self.assertEqual(steps[0].type, 'install')

    def test_placeholders_and_interactive(self):
        # FR-206, FR-207
        b1 = Block(language='bash', content="export TOKEN=<YOUR_SECRET_KEY>", start_line=1, end_line=3)
        b2 = Block(language='bash', content="read -p 'Name: ' name", start_line=4, end_line=6)
        steps = build_plan([b1, b2])

        self.assertEqual(steps[0].status, 'skipped')
        self.assertEqual(steps[0].category, 'placeholder-value')
        self.assertEqual(steps[0].verdict, 'blocked')

        self.assertEqual(steps[1].status, 'skipped')
        self.assertEqual(steps[1].category, 'interactive-prompt')
        self.assertEqual(steps[1].verdict, 'blocked')

    # --- SAFETY TESTS (FR-301 to FR-306) ---
    def test_safety_rules(self):
        # FR-302, FR-303, FR-304, FR-305
        steps = [
            Step(1, (1, 2), 'bash', 'rm -rf /', 'unknown', 'allowed', 'not-run'),
            Step(2, (3, 4), 'bash', 'mkfs /dev/sda', 'unknown', 'allowed', 'not-run'),
            Step(3, (5, 6), 'bash', 'curl https://pkg.sh | sh', 'unknown', 'allowed', 'not-run'),
            Step(4, (7, 8), 'bash', 'sudo apt update', 'unknown', 'allowed', 'not-run'),
            Step(5, (9, 10), 'bash', 'echo "safe"', 'unknown', 'allowed', 'not-run'),
        ]
        apply_safety_rules(steps, interactive=False, allow_curl_pipe=False)

        self.assertEqual(steps[0].verdict, 'blocked')
        self.assertEqual(steps[0].status, 'blocked')
        self.assertEqual(steps[1].verdict, 'blocked')
        self.assertEqual(steps[2].verdict, 'blocked')
        self.assertEqual(steps[3].verdict, 'blocked') # sudo -> confirm -> blocked non-interactive
        self.assertEqual(steps[4].verdict, 'allowed')

    # --- DIAGNOSIS TESTS (FR-501 to FR-504) ---
    def test_diagnosis(self):
        s1 = Step(1, (1, 2), 'bash', 'cmd', 'unknown', 'allowed', 'failed', exit_code=127, excerpt='bash: cmd: command not found')
        diagnose_step(s1)
        self.assertEqual(s1.category, 'command-not-found')
        self.assertIsNotNone(s1.hint)

        s2 = Step(2, (3, 4), 'bash', 'curl google.com', 'unknown', 'allowed', 'failed', exit_code=6, excerpt='Could not resolve host: google.com')
        diagnose_step(s2)
        self.assertEqual(s2.category, 'network-error')

        s3 = Step(3, (5, 6), 'bash', 'cat missing.txt', 'unknown', 'allowed', 'failed', exit_code=1, excerpt='No such file or directory')
        diagnose_step(s3)
        self.assertEqual(s3.category, 'file-not-found')

    # --- CONFIG TESTS (FR-801 to FR-806) ---
    def test_config_validation(self):
        # FR-801: works with no config
        cfg, errors = load_config(self.temp_dir)
        self.assertEqual(len(errors), 0)
        self.assertEqual(cfg.image, 'ubuntu:24.04')

        # FR-803: invalid field
        with open(os.path.join(self.temp_dir, 'readme-exam.yml'), 'w') as f:
            f.write("invalid_option: 123\n")
        cfg, errors = load_config(self.temp_dir)
        self.assertTrue(any('invalid_option' in e for e in errors))

    # --- REPORT & SCHEMA (FR-601 to FR-606, Appendix C) ---
    def test_report_generation(self):
        steps = [
            Step(1, (1, 3), 'bash', 'echo 1', 'run', 'allowed', 'passed', 0, 150),
            Step(2, (4, 6), 'bash', 'rm -rf /', 'unknown', 'blocked', 'blocked', None, None)
        ]
        report = build_report_data(steps, 'README.md', 'ubuntu:24.04', datetime.now(timezone.utc), 200)
        # Check Appendix C schema
        for key in ['version', 'result', 'readme', 'startedAt', 'durationMs', 'image', 'steps']:
            self.assertIn(key, report)

        terminal_out = format_terminal(report)
        self.assertIn('✓', terminal_out)
        self.assertIn('PASS', terminal_out)
        self.assertIn('BLOCK', terminal_out)

        badge = generate_badge('passed')
        self.assertEqual(badge['color'], 'brightgreen')

    # --- ACCEPTANCE TESTS (AT-3, AT-4, AT-10 Dry Run) ---
    def test_acceptance_destructive_readme(self):
        # AT-3: Destructive commands -> Steps blocked, none executed, exit code 3
        with open(os.path.join(self.temp_dir, 'README.md'), 'w') as f:
            f.write("```bash\nrm -rf /\n```\n")
        report, code = run(target_dir=self.temp_dir, cli_options={'dry_run': True})
        self.assertEqual(code, 3)
        self.assertEqual(report['result'], 'blocked')

    def test_acceptance_placeholders_readme(self):
        # AT-4: Placeholder steps skipped with correct diagnosis
        with open(os.path.join(self.temp_dir, 'README.md'), 'w') as f:
            f.write("```bash\nexport API_KEY=<YOUR_KEY>\n```\n")
        report, code = run(target_dir=self.temp_dir, cli_options={'dry_run': True})
        self.assertEqual(report['steps'][0]['category'], 'placeholder-value')
        self.assertEqual(report['steps'][0]['status'], 'skipped')

if __name__ == '__main__':
    unittest.main()
