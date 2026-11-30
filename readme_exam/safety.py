"""
Safety Module
FR-301 to FR-306
"""
import os
import json
import re
from typing import List, Optional, Dict, Any
from .models import Step

DEFAULT_SAFETY_RULES = [
    {"id": "rm-rf-root", "description": "Recursive deletion at filesystem root or home", "pattern": r"\brm\s+(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)\s+(/|~|\$HOME|/home)", "verdict": "blocked"},
    {"id": "rm-rf-wildcard", "description": "Recursive deletion with wildcard", "pattern": r"\brm\s+(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)\s+\*", "verdict": "blocked"},
    {"id": "mkfs", "description": "Disk formatting command", "pattern": r"\bmkfs\b", "verdict": "blocked"},
    {"id": "dd-of-dev", "description": "Direct disk write", "pattern": r"\bdd\b.*\bof\s*=\s*/dev/", "verdict": "blocked"},
    {"id": "fdisk", "description": "Partition manipulation", "pattern": r"\bfdisk\b", "verdict": "blocked"},
    {"id": "chmod-777-recursive", "description": "Recursive permissive chmod", "pattern": r"\bchmod\s+(-[a-zA-Z]*R|--recursive)\s+777\b", "verdict": "blocked"},
    {"id": "sudo", "description": "Privilege escalation with sudo", "pattern": r"\bsudo\b", "verdict": "confirm"},
    {"id": "su-root", "description": "Switch to root user", "pattern": r"\bsu\s+(root|-\s*$)", "verdict": "blocked"},
    {"id": "curl-pipe-sh", "description": "Piping downloaded content into shell", "pattern": r"\b(curl|wget)\b.*\|\s*(bash|sh|zsh)", "verdict": "blocked"},
    {"id": "eval-curl", "description": "Eval of downloaded content", "pattern": r"\beval\b.*\$\((curl|wget)", "verdict": "blocked"},
    {"id": "shutdown", "description": "System shutdown or reboot", "pattern": r"\b(shutdown|reboot|poweroff|halt|init\s+[06])\b", "verdict": "blocked"},
    {"id": "systemctl-critical", "description": "Stopping critical system services", "pattern": r"\bsystemctl\s+(stop|disable)\s+(docker|ssh|sshd|networking|systemd)", "verdict": "blocked"},
]

def load_safety_rules(custom_path: Optional[str] = None) -> List[Dict[str, Any]]:
    """FR-306: Safety rules stored in a documented, human-readable file."""
    if custom_path and os.path.exists(custom_path):
        try:
            with open(custom_path, 'r') as f:
                return json.load(f)
        except Exception:
            pass

    # Built-in data file
    data_path = os.path.join(os.path.dirname(__file__), '..', 'src', 'data', 'safety-rules.json')
    if os.path.exists(data_path):
        try:
            with open(data_path, 'r') as f:
                return json.load(f)
        except Exception:
            pass

    return DEFAULT_SAFETY_RULES

def apply_safety_rules(steps: List[Step], interactive: bool = False, allow_curl_pipe: bool = False, custom_path: Optional[str] = None) -> List[Step]:
    """
    FR-301: Assign verdict of allowed, blocked, or confirm.
    FR-302: Block destructive-pattern rules.
    FR-303: Block piping downloaded content directly into shell.
    FR-304: Treat confirm as blocked when non-interactive.
    FR-305: Report blocked steps as blocked and not as failures.
    """
    rules = load_safety_rules(custom_path)

    for step in steps:
        if step.status == 'skipped':
            continue

        matched = False
        for rule in rules:
            if rule['id'] == 'curl-pipe-sh' and allow_curl_pipe:
                continue

            if re.search(rule['pattern'], step.command, re.IGNORECASE):
                verdict = rule['verdict']
                if verdict == 'confirm' and not interactive:
                    verdict = 'blocked'

                step.verdict = verdict
                if verdict == 'blocked':
                    step.status = 'blocked'
                matched = True
                break

        if not matched:
            step.verdict = 'allowed'

    return steps
