"""
README Exam - Core Types and Constants
Strictly adhering to SRS v0.1:
- Appendix A: Failure Categories
- Appendix B: Exit Codes
- Appendix C: report.json schema
"""
from dataclasses import dataclass, asdict, field
from typing import List, Optional, Tuple, Dict, Any

SHELL_LANGUAGES = ['bash', 'sh', 'shell', 'console', 'zsh', '']

EXIT_CODES = {
    'ALL_PASSED': 0,
    'STEP_FAILED': 1,
    'CONFIG_ERROR': 2,
    'STEPS_BLOCKED': 3,
    'ENV_ERROR': 4,
}

@dataclass
class Block:
    language: str
    content: str
    start_line: int
    end_line: int
    skip: bool = False

@dataclass
class Step:
    id: int
    lines: Tuple[int, int]
    language: str
    command: str
    type: str # install, run, test, unknown
    verdict: str # allowed, blocked, confirm
    status: str # passed, failed, skipped, blocked, not-run
    exit_code: Optional[int] = None
    duration_ms: Optional[int] = None
    category: Optional[str] = None
    hint: Optional[str] = None
    excerpt: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            'id': self.id,
            'lines': list(self.lines),
            'language': self.language,
            'command': self.command,
            'type': self.type,
            'verdict': self.verdict,
            'status': self.status,
            'exitCode': self.exit_code,
            'durationMs': self.duration_ms,
            'category': self.category,
            'hint': self.hint,
            'excerpt': self.excerpt
        }

@dataclass
class Config:
    image: str = 'ubuntu:24.04'
    timeout_step: int = 120
    timeout_total: int = 900
    network: str = 'on'
    skip: List[int] = field(default_factory=list)
    env: Dict[str, str] = field(default_factory=dict)
    languages: List[str] = field(default_factory=lambda: list(SHELL_LANGUAGES))
    report_link: bool = True
    allow_root: bool = False
    continue_on_failure: bool = False
    format: str = 'terminal'
    out_dir: str = '.'
    dry_run: bool = False
    memory_limit: str = '2g'
    cpu_limit: str = '2'
