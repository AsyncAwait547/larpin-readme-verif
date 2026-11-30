"""
Diagnosis Module
FR-501 to FR-504
"""
import os
import json
import re
from typing import List, Optional, Dict, Any
from .models import Step

DEFAULT_DIAGNOSIS_RULES = [
    {"id": "cmd-not-found-127", "category": "command-not-found", "exitCode": 127, "hint": "The command was not found. Check that it is installed and on the PATH."},
    {"id": "cmd-not-found-text", "category": "command-not-found", "outputPattern": r"command not found", "hint": "The command was not found. Check that it is installed and on the PATH."},
    {"id": "cmd-not-found-bash", "category": "command-not-found", "outputPattern": r"No such file or directory.*bash", "hint": "The command binary was not found."},
    {"id": "permission-denied", "category": "permission-denied", "outputPattern": r"[Pp]ermission denied", "hint": "The operation was denied. The command may need elevated permissions."},
    {"id": "permission-eacces", "category": "permission-denied", "exitCode": 126, "hint": "Permission denied when trying to execute the command."},
    {"id": "network-dns", "category": "network-error", "outputPattern": r"Could not resolve host|Temporary failure in name resolution|getaddrinfo", "hint": "DNS resolution failed. Check network access and the hostname."},
    {"id": "network-connection", "category": "network-error", "outputPattern": r"Connection refused|Connection timed out|Network is unreachable|ETIMEDOUT|ECONNREFUSED", "hint": "Network connection failed. Check that the target host is reachable."},
    {"id": "network-ssl", "category": "network-error", "outputPattern": r"SSL|certificate|TLS", "hint": "SSL/TLS error during network request."},
    {"id": "file-not-found", "category": "file-not-found", "outputPattern": r"No such file or directory", "hint": "A referenced file or directory was not found."},
    {"id": "missing-prereq-python", "category": "missing-prerequisite", "outputPattern": r"ModuleNotFoundError|ImportError|No module named", "hint": "A required Python module is not installed."},
    {"id": "missing-prereq-node", "category": "missing-prerequisite", "outputPattern": r"Cannot find module|MODULE_NOT_FOUND|Cannot find package", "hint": "A required Node.js module is not installed. Run npm install first."},
    {"id": "missing-prereq-pkg", "category": "missing-prerequisite", "outputPattern": r"Unable to locate package|E: Package .* has no installation candidate", "hint": "A system package is not available. Update the package list or install it."},
    {"id": "version-mismatch", "category": "version-mismatch", "outputPattern": r"Unsupported .* version|requires .* version|engine .* is incompatible", "hint": "The installed version of a tool or runtime is not compatible."},
    {"id": "interactive-timeout", "category": "interactive-prompt", "outputPattern": r"Timed out waiting for input|read:.* timed out", "hint": "The command waited for interactive input that was not provided."},
]

def load_diagnosis_rules(custom_path: Optional[str] = None) -> List[Dict[str, Any]]:
    """FR-503 / NFR-M1: Diagnosis rules in separate data file."""
    if custom_path and os.path.exists(custom_path):
        try:
            with open(custom_path, 'r') as f:
                return json.load(f)
        except Exception:
            pass

    data_path = os.path.join(os.path.dirname(__file__), '..', 'src', 'data', 'diagnosis-rules.json')
    if os.path.exists(data_path):
        try:
            with open(data_path, 'r') as f:
                return json.load(f)
        except Exception:
            pass

    return DEFAULT_DIAGNOSIS_RULES

def diagnose_step(step: Step, custom_path: Optional[str] = None) -> Step:
    """
    FR-501: Assign every failed step one failure category from Appendix A.
    FR-502: Attach a one-line hint.
    FR-503: Deterministic rules over exit code and output text only.
    """
    if step.status != 'failed':
        return step
    if step.category:
        return step

    rules = load_diagnosis_rules(custom_path)
    output = step.excerpt or ''

    for rule in rules:
        matched = False
        if 'exitCode' in rule and rule['exitCode'] == step.exit_code:
            matched = True
        elif 'outputPattern' in rule and re.search(rule['outputPattern'], output, re.IGNORECASE):
            matched = True

        if matched:
            step.category = rule['category']
            step.hint = rule['hint']
            return step

    step.category = 'unknown'
    step.hint = 'The step failed but no specific diagnosis rule matched. Check the log excerpt.'
    return step

def diagnose_all_steps(steps: List[Step], custom_path: Optional[str] = None) -> List[Step]:
    for step in steps:
        if step.status == 'failed':
            diagnose_step(step, custom_path)
    return steps
