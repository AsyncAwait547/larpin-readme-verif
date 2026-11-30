#!/usr/bin/env python3
"""
README Exam CLI executable
Section 3.1
"""
import os
import sys

# Ensure readme_exam is importable
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import argparse
from readme_exam import run

def main():
    parser = argparse.ArgumentParser(
        prog='readme-exam',
        description='Test your README by running its shell commands in a container'
    )
    parser.add_argument('path', nargs='?', default='.', help='Directory containing the README (default: current directory)')
    parser.add_argument('--config', help='Path to configuration file')
    parser.add_argument('--image', help='Container image to use')
    parser.add_argument('--timeout-step', type=int, help='Per-step timeout in seconds')
    parser.add_argument('--timeout-total', type=int, help='Total run timeout in seconds')
    parser.add_argument('--network', choices=['on', 'off'], help='Container network access')
    parser.add_argument('--format', choices=['terminal', 'json', 'markdown'], default='terminal', help='Output format')
    parser.add_argument('--out', help='Output directory for report files')
    parser.add_argument('--allow-root', action='store_true', help='Allow running as root in container')
    parser.add_argument('--dry-run', action='store_true', help='Parse, plan and safety-check without executing')
    parser.add_argument('--continue-on-failure', action='store_true', help='Continue after a step fails')

    args = parser.parse_args()

    cli_opts = {}
    if args.image: cli_opts['image'] = args.image
    if args.timeout_step is not None: cli_opts['timeout_step'] = args.timeout_step
    if args.timeout_total is not None: cli_opts['timeout_total'] = args.timeout_total
    if args.network: cli_opts['network'] = args.network
    if args.format: cli_opts['format'] = args.format
    if args.out: cli_opts['out_dir'] = args.out
    if args.allow_root: cli_opts['allow_root'] = True
    if args.dry_run: cli_opts['dry_run'] = True
    if args.continue_on_failure: cli_opts['continue_on_failure'] = True

    try:
        _, exit_code = run(
            target_dir=args.path,
            config_path=args.config,
            cli_options=cli_opts
        )
        sys.exit(exit_code)
    except Exception as e:
        print(f"Error: {e}", file=sys.stderr)
        sys.exit(4)

if __name__ == '__main__':
    main()
