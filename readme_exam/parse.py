"""
Discovery and Parsing Module
FR-101 to FR-107
"""
import os
from typing import Optional, List
from .models import Block, SHELL_LANGUAGES

README_CANDIDATES = ['README.md', 'README.markdown', 'README']

def find_readme(target_dir: str) -> Optional[str]:
    """FR-101: Locate README in target directory case-insensitively (.md, .markdown, or none)."""
    if not os.path.exists(target_dir) or not os.path.isdir(target_dir):
        return None
    try:
        entries = os.listdir(target_dir)
    except OSError:
        return None

    entry_map = {e.lower(): e for e in entries}
    for candidate in README_CANDIDATES:
        if candidate.lower() in entry_map:
            return os.path.join(target_dir, entry_map[candidate.lower()])
    return None

def parse_readme(content: str, allowed_languages: Optional[List[str]] = None) -> List[Block]:
    """
    Parse README to extract fenced code blocks according to CommonMark principles.
    FR-102: CommonMark-compliant block boundary parsing (state machine for fences).
    FR-103: Extract bash, sh, shell, console, zsh, or unlabelled code blocks.
    FR-104: Record language label, start line, and end line.
    FR-105: Ignore indented code blocks and inline code.
    FR-106: Skip blocks preceded by <!-- readme-exam: skip -->.
    """
    if allowed_languages is None:
        allowed_languages = [l.lower() for l in SHELL_LANGUAGES]
    else:
        allowed_languages = [l.lower() for l in allowed_languages]

    lines = content.split('\n')
    blocks: List[Block] = []

    # Map lines that contain comment marker: readme-exam: skip
    skip_markers = set()
    for idx, line in enumerate(lines):
        clean = line.strip().lower()
        if clean.startswith('<!--') and clean.endswith('-->'):
            inner = clean[4:-3].strip()
            if inner == 'readme-exam: skip':
                skip_markers.add(idx + 1) # 1-based line number

    in_fence = False
    fence_char = ''
    fence_length = 0
    fence_lang = ''
    fence_start_line = 0
    fence_lines: List[str] = []

    for idx, line in enumerate(lines):
        line_num = idx + 1
        stripped = line.strip()

        if not in_fence:
            # Check for fence opening (``` or ~~~ at least 3 chars)
            # Not indented more than 3 spaces per CommonMark
            indent = len(line) - len(line.lstrip(' '))
            if indent <= 3 and (stripped.startswith('```') or stripped.startswith('~~~')):
                char = stripped[0]
                run_len = 0
                while run_len < len(stripped) and stripped[run_len] == char:
                    run_len += 1
                if run_len >= 3:
                    in_fence = True
                    fence_char = char
                    fence_length = run_len
                    fence_start_line = line_num
                    fence_lang = stripped[run_len:].strip().split()[0].lower() if len(stripped) > run_len else ''
                    fence_lines = []
        else:
            # Check for fence closing
            indent = len(line) - len(line.lstrip(' '))
            if indent <= 3 and stripped.startswith(fence_char * fence_length):
                closing_run = 0
                while closing_run < len(stripped) and stripped[closing_run] == fence_char:
                    closing_run += 1
                if closing_run >= fence_length and stripped[closing_run:].strip() == '':
                    # Closes fence
                    if fence_lang in allowed_languages:
                        is_skip = (fence_start_line - 1) in skip_markers
                        blocks.append(Block(
                            language=fence_lang,
                            content='\n'.join(fence_lines),
                            start_line=fence_start_line,
                            end_line=line_num,
                            skip=is_skip
                        ))
                    in_fence = False
                    continue
            fence_lines.append(line)

    return blocks
