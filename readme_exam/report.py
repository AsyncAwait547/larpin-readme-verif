"""
Reporting Module
FR-601 to FR-606
Appendix B & Appendix C
"""
import os
import json
from datetime import datetime, timezone
from typing import List, Dict, Any, Tuple
from .models import Step, EXIT_CODES

STATUS_SYMBOLS = {
    'passed': '✓',
    'failed': '✗',
    'skipped': '⊘',
    'blocked': '⊘',
    'not-run': '·',
}

STATUS_LABELS = {
    'passed': 'PASS',
    'failed': 'FAIL',
    'skipped': 'SKIP',
    'blocked': 'BLOCK',
    'not-run': 'N/A',
}

def compute_result(steps: List[Step]) -> str:
    """Determine overall run result: passed, failed, blocked, or error."""
    has_failed = any(s.status == 'failed' for s in steps)
    has_blocked = any(s.status == 'blocked' for s in steps)
    has_passed = any(s.status == 'passed' for s in steps)

    if has_failed:
        return 'failed'
    if has_blocked and not has_passed:
        return 'blocked'
    if has_blocked or has_passed:
        return 'passed'
    if steps and all(s.status in ('passed', 'skipped', 'not-run') for s in steps):
        return 'passed'
    return 'error'

def compute_exit_code(result: str, steps: List[Step]) -> int:
    """
    Appendix B: Exit Codes
    0: All allowed steps passed
    1: At least one step failed
    2: Configuration error or no runnable steps found
    3: One or more steps were blocked by the safety rules and none failed
    4: Environment error, such as Docker not available
    """
    if result == 'passed':
        return EXIT_CODES['ALL_PASSED']
    elif result == 'failed':
        return EXIT_CODES['STEP_FAILED']
    elif result == 'blocked':
        return EXIT_CODES['STEPS_BLOCKED']
    else:
        return EXIT_CODES['CONFIG_ERROR']

def build_report_data(steps: List[Step], readme_path: str, image: str, started_at: datetime, duration_ms: int) -> Dict[str, Any]:
    """Appendix C: report.json Schema."""
    result = compute_result(steps)
    return {
        'version': '0.1.0',
        'result': result,
        'readme': readme_path,
        'startedAt': started_at.isoformat(),
        'durationMs': duration_ms,
        'image': image,
        'steps': [s.to_dict() for s in steps]
    }

def format_terminal(report: Dict[str, Any]) -> str:
    """FR-601 & NFR-U3: Terminal summary with symbols, labels and without relying solely on color."""
    lines = [
        "",
        "═══════════════════════════════════════════════",
        f"  README Exam — {report['readme']}",
        "═══════════════════════════════════════════════",
        ""
    ]

    for step in report['steps']:
        sym = STATUS_SYMBOLS.get(step['status'], '?')
        lbl = STATUS_LABELS.get(step['status'], step['status'])
        vrd = f" [{step['verdict'].upper()}]" if step['verdict'] != 'allowed' else ""
        lines.append(f"  {sym} Step {step['id']} [{lbl}]{vrd}  L{step['lines'][0]}-{step['lines'][1]}  {step['type']}")
        cmd = step['command']
        display_cmd = (cmd[:69] + '...') if len(cmd) > 72 else cmd
        lines.append(f"    {display_cmd}")
        if step.get('hint'):
            lines.append(f"    → {step['hint']}")
        if step.get('durationMs') is not None:
            lines.append(f"    ⏱ {step['durationMs'] / 1000:.1f}s")
        lines.append("")

    lines.append("───────────────────────────────────────────────")
    counts = {s: 0 for s in ['passed', 'failed', 'skipped', 'blocked', 'not-run']}
    for step in report['steps']:
        counts[step['status']] = counts.get(step['status'], 0) + 1

    lines.append(
        f"  Result: {report['result'].upper()}  |  "
        f"{counts['passed']} passed  {counts['failed']} failed  "
        f"{counts['skipped']} skipped  {counts['blocked']} blocked  {counts['not-run']} not-run"
    )
    lines.append(f"  Duration: {report['durationMs'] / 1000:.1f}s  |  Image: {report['image']}")
    lines.append("═══════════════════════════════════════════════")
    lines.append("")
    return '\n'.join(lines)

def format_markdown(report: Dict[str, Any], show_link: bool = True) -> str:
    """FR-603 & FR-606: Markdown report suitable for GitHub step summary."""
    lines = [
        "# README Exam Report",
        "",
        f"**Result:** {'✅' if report['result'] == 'passed' else '❌' if report['result'] == 'failed' else '⚠️'} {report['result'].upper()}",
        f"**README:** `{report['readme']}`",
        f"**Image:** `{report['image']}`",
        f"**Duration:** {report['durationMs'] / 1000:.1f}s",
        "",
        "## Steps",
        "",
        "| # | Status | Verdict | Type | Command | Duration | Category |",
        "|---|--------|---------|------|---------|----------|----------|"
    ]

    for step in report['steps']:
        st = step['status']
        emoji = '✅' if st == 'passed' else '❌' if st == 'failed' else '🚫' if st == 'blocked' else '⏭️' if st == 'skipped' else '⬜'
        cmd = step['command']
        display_cmd = (cmd[:37] + '...') if len(cmd) > 40 else cmd
        dur = f"{step['durationMs'] / 1000:.1f}s" if step.get('durationMs') is not None else "-"
        cat = step.get('category') or "-"
        lines.append(f"| {step['id']} | {emoji} {st} | {step['verdict']} | {step['type']} | `{display_cmd}` | {dur} | {cat} |")

    failed = [s for s in report['steps'] if s['status'] == 'failed']
    if failed:
        lines.append("")
        lines.append("## Failure Details")
        for s in failed:
            lines.append("")
            lines.append(f"### Step {s['id']}: {s.get('category') or 'unknown'}")
            lines.append(f"**Command:** `{s['command']}`")
            if s.get('hint'):
                lines.append(f"**Hint:** {s['hint']}")
            if s.get('excerpt'):
                lines.append("")
                lines.append("<details><summary>Log excerpt</summary>")
                lines.append("")
                lines.append("```")
                lines.append(s['excerpt'])
                lines.append("```")
                lines.append("</details>")

    if show_link:
        lines.append("")
        lines.append("---")
        lines.append("*Tested by [README Exam](https://github.com/larpintech/readme-exam)*")

    lines.append("")
    return '\n'.join(lines)

def generate_badge(result: str) -> Dict[str, Any]:
    """FR-604: Shields.io compatible badge format."""
    colors = {
        'passed': 'brightgreen',
        'failed': 'red',
        'blocked': 'orange',
        'error': 'lightgrey',
    }
    return {
        'schemaVersion': 1,
        'label': 'README',
        'message': result,
        'color': colors.get(result, 'lightgrey')
    }

def write_reports(report: Dict[str, Any], out_dir: str, show_link: bool = True):
    """FR-602 to FR-604: Write report.json, report.md, badge.json."""
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, 'report.json'), 'w') as f:
        json.dump(report, f, indent=2)
        f.write('\n')

    with open(os.path.join(out_dir, 'report.md'), 'w') as f:
        f.write(format_markdown(report, show_link))

    with open(os.path.join(out_dir, 'badge.json'), 'w') as f:
        json.dump(generate_badge(report['result']), f, indent=2)
        f.write('\n')
