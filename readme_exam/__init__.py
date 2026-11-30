"""
README Exam - Main Orchestration and Library Interface
Section 2 & Section 3
"""
import os
import sys
import time
from datetime import datetime, timezone
from typing import Optional, Dict, Any, Tuple

from .models import Config, Step, EXIT_CODES
from .config import load_config, merge_cli_options
from .parse import find_readme, parse_readme
from .plan import build_plan
from .safety import apply_safety_rules
from .execute import check_docker, create_container, execute_all_steps, remove_container, setup_cleanup
from .diagnose import diagnose_all_steps
from .report import build_report_data, format_terminal, format_markdown, write_reports, compute_exit_code

def run(target_dir: str = '.', config_path: Optional[str] = None, cli_options: Optional[Dict[str, Any]] = None) -> Tuple[Dict[str, Any], int]:
    target_dir = os.path.abspath(target_dir)
    started_at = datetime.now(timezone.utc)
    setup_cleanup()

    # 1. Config loading & validation (FR-801 to FR-803)
    config, errors = load_config(target_dir, config_path)
    if errors:
        for err in errors:
            print(f"Error in configuration: {err}", file=sys.stderr)
        report = build_report_data([], target_dir, config.image, started_at, 0)
        return report, EXIT_CODES['CONFIG_ERROR']

    # FR-806: Merge CLI options
    if cli_options:
        config = merge_cli_options(config, cli_options)

    # 2. Locate README (FR-101, FR-107)
    readme_file = find_readme(target_dir)
    if not readme_file:
        print(f"Error: No README found in {target_dir} (.md, .markdown, or none).", file=sys.stderr)
        report = build_report_data([], target_dir, config.image, started_at, 0)
        return report, EXIT_CODES['CONFIG_ERROR']

    # 3. Parse README (FR-102 to FR-106)
    try:
        with open(readme_file, 'r', encoding='utf-8', errors='replace') as f:
            content = f.read()
    except Exception as e:
        print(f"Error reading README file: {e}", file=sys.stderr)
        report = build_report_data([], readme_file, config.image, started_at, 0)
        return report, EXIT_CODES['CONFIG_ERROR']

    blocks = parse_readme(content, config.languages)
    if not blocks:
        # FR-107: no runnable block found -> exit code 2
        print(f"Error: No runnable code blocks found in {readme_file}.", file=sys.stderr)
        report = build_report_data([], readme_file, config.image, started_at, 0)
        return report, EXIT_CODES['CONFIG_ERROR']

    # 4. Plan (FR-201 to FR-207)
    steps = build_plan(blocks, config.skip)
    if not steps:
        print(f"Error: No runnable steps derived from code blocks.", file=sys.stderr)
        report = build_report_data([], readme_file, config.image, started_at, 0)
        return report, EXIT_CODES['CONFIG_ERROR']

    # 5. Safety (FR-301 to FR-306)
    steps = apply_safety_rules(steps, interactive=False)

    # 6. Dry run check
    if config.dry_run:
        duration_ms = int((time.time() - started_at.timestamp()) * 1000)
        report = build_report_data(steps, readme_file, config.image, started_at, duration_ms)
        if config.format == 'terminal':
            print(format_terminal(report))
            print("(Dry run — no commands executed)")
        elif config.format == 'markdown':
            print(format_markdown(report, config.report_link))
        elif config.format == 'json':
            import json
            print(json.dumps(report, indent=2))

        write_reports(report, config.out_dir, config.report_link)
        return report, compute_exit_code(report['result'], steps)

    # 7. Check Docker daemon (FR-401 precondition / Appendix B code 4)
    if not check_docker():
        print("Error: Docker is not available or Docker daemon is unreachable.", file=sys.stderr)
        print("Action: Ensure Docker is installed and the daemon is running.", file=sys.stderr)
        duration_ms = int((time.time() - started_at.timestamp()) * 1000)
        report = build_report_data(steps, readme_file, config.image, started_at, duration_ms)
        return report, EXIT_CODES['ENV_ERROR']

    # 8. Container execution (FR-401 to FR-412)
    container_name = None
    try:
        container_name = create_container(target_dir, config)
        steps = execute_all_steps(container_name, steps, config)
        steps = diagnose_all_steps(steps)
    except Exception as e:
        print(f"Execution failed: {e}", file=sys.stderr)
        duration_ms = int((time.time() - started_at.timestamp()) * 1000)
        report = build_report_data(steps, readme_file, config.image, started_at, duration_ms)
        return report, EXIT_CODES['ENV_ERROR']
    finally:
        if container_name:
            remove_container(container_name)

    # 9. Report generation (FR-601 to FR-606)
    duration_ms = int((time.time() - started_at.timestamp()) * 1000)
    report = build_report_data(steps, readme_file, config.image, started_at, duration_ms)

    if config.format == 'terminal':
        print(format_terminal(report))
    elif config.format == 'markdown':
        print(format_markdown(report, config.report_link))
    elif config.format == 'json':
        import json
        print(json.dumps(report, indent=2))

    write_reports(report, config.out_dir, config.report_link)
    exit_code = compute_exit_code(report['result'], steps)
    return report, exit_code
