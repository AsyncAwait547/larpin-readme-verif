"""
Planning Module
FR-201 to FR-207
"""
import re
from typing import List, Optional
from .models import Block, Step

PLACEHOLDER_PATTERNS = [
    re.compile(r'<[A-Za-z0-9_\-]+>'),
    re.compile(r'\{[A-Za-z0-9_\-]+\}'),
    re.compile(r'\bYOUR[A-Z0-9_\-]+\b'),
    re.compile(r'\byour[_\-]?\w+', re.IGNORECASE),
]

INTERACTIVE_COMMANDS = [
    re.compile(r'^\s*read\b'),
    re.compile(r'\bsudo\b.*-S'),
    re.compile(r'\bpasswd\b'),
    re.compile(r'\bssh\b'),
    re.compile(r'\bnano\b'),
    re.compile(r'\bvim?\b'),
    re.compile(r'\bless\b'),
    re.compile(r'\bmore\b'),
    re.compile(r'\btop\b$'),
    re.compile(r'\bhtop\b$'),
]

TYPE_RULES = [
    (re.compile(r'\b(npm|yarn|pnpm|pip|pip3|apt|apt-get|brew|cargo|gem|go)\s+(install|add|i)\b'), 'install'),
    (re.compile(r'\b(npm|yarn|pnpm)\s+ci\b'), 'install'),
    (re.compile(r'\bcurl\b.*\|\s*(bash|sh)\b'), 'install'),
    (re.compile(r'\bwget\b.*\|\s*(bash|sh)\b'), 'install'),
    (re.compile(r'\bgit\s+clone\b'), 'install'),
    (re.compile(r'\bmake\s+install\b'), 'install'),
    (re.compile(r'\b(npm|yarn|pnpm)\s+test\b'), 'test'),
    (re.compile(r'\bpytest\b'), 'test'),
    (re.compile(r'\bgo\s+test\b'), 'test'),
    (re.compile(r'\bcargo\s+test\b'), 'test'),
    (re.compile(r'\bmake\s+test\b'), 'test'),
    (re.compile(r'\bvitest\b'), 'test'),
    (re.compile(r'\bjest\b'), 'test'),
    (re.compile(r'\bmocha\b'), 'test'),
]

def has_placeholder(command: str) -> bool:
    """FR-206: Detect placeholders in command."""
    return any(p.search(command) for p in PLACEHOLDER_PATTERNS)

def is_interactive(command: str) -> bool:
    """FR-207: Detect interactive commands."""
    return any(p.search(command) for p in INTERACTIVE_COMMANDS)

def classify_type(command: str) -> str:
    """FR-205: Classify step type using documented keyword rules."""
    for pattern, stype in TYPE_RULES:
        if pattern.search(command):
            return stype
    if re.search(r'\b(node|python|python3|go\s+run|cargo\s+run|npm\s+(start|run)|make)\b', command):
        return 'run'
    return 'unknown'

def normalise_block(block: Block) -> List[str]:
    is_console = block.language.lower() == 'console'
    raw_lines = block.content.split('\n')

    # Step A: FR-203 join backslash continuations first
    joined: List[str] = []
    buffer = ''
    for line in raw_lines:
        s = line.rstrip()
        if s.endswith('\\'):
            buffer += s[:-1] + ' '
        else:
            buffer += line
            joined.append(buffer)
            buffer = ''
    if buffer:
        joined.append(buffer)

    raw_lines = joined

    # Step B: FR-204 & FR-202 for console blocks
    if is_console:
        filtered = []
        for line in raw_lines:
            s = line.lstrip()
            if s.startswith('$'):
                filtered.append(s[1:].lstrip(' '))
            elif s == '':
                filtered.append('')
            # lines without prompt following a prompted line are omitted
        raw_lines = filtered

    return [l.strip() for l in raw_lines if l.strip()]

def build_plan(blocks: List[Block], skip_ids: Optional[List[int]] = None) -> List[Step]:
    """FR-201: Build an ordered execution plan."""
    if skip_ids is None:
        skip_ids = []

    steps: List[Step] = []
    step_id = 1

    for block in blocks:
        if block.skip:
            step_id += 1
            continue

        if step_id in skip_ids:
            step_id += 1
            continue

        commands = normalise_block(block)
        if not commands:
            step_id += 1
            continue

        cmd_str = ' && '.join(commands)

        step = Step(
            id=step_id,
            lines=(block.start_line, block.end_line),
            language=block.language,
            command=cmd_str,
            type=classify_type(cmd_str),
            verdict='allowed',
            status='not-run'
        )

        # FR-206: Detect placeholder
        if has_placeholder(cmd_str):
            step.status = 'skipped'
            step.verdict = 'blocked'
            step.category = 'placeholder-value'
            step.hint = 'This command contains a placeholder value that must be replaced before running.'
        # FR-207: Detect interactive
        elif is_interactive(cmd_str):
            step.status = 'skipped'
            step.verdict = 'blocked'
            step.category = 'interactive-prompt'
            step.hint = 'This command waits for interactive input and cannot be run automatically.'

        steps.append(step)
        step_id += 1

    return steps
