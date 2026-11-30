"""
Execution Module
FR-401 to FR-412
"""
import os
import sys
import time
import uuid
import signal
import subprocess
from typing import List, Optional, Tuple, Dict, Any
from .models import Step, Config

_active_container: Optional[str] = None

def check_docker() -> bool:
    """Check if docker CLI is available and docker daemon is reachable."""
    try:
        res = subprocess.run(['docker', 'info'], stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=10)
        return res.returncode == 0
    except Exception:
        return False

def generate_container_name() -> str:
    return f"readme-exam-{uuid.uuid4().hex[:12]}"

def create_container(repo_path: str, config: Config) -> str:
    """
    FR-401: Fresh container per run.
    FR-402: Copy repository into container, no bind-mounts.
    FR-408: Limit to 2 GB memory and 2 CPUs by default.
    FR-409: Run commands as non-root user by default (1000:1000).
    FR-410: Do not mount Docker socket, do not start in privileged mode.
    FR-411: Pass no host environment variables except configured.
    FR-412: Support disabling network access.
    """
    global _active_container
    name = generate_container_name()

    cmd = [
        'docker', 'create',
        '--name', name,
        '--memory', config.memory_limit,
        '--cpus', config.cpu_limit,
        '--security-opt', 'no-new-privileges',
    ]

    if config.network == 'off':
        cmd.extend(['--network', 'none'])

    if not config.allow_root:
        cmd.extend(['--user', '1000:1000'])

    for k, v in config.env.items():
        cmd.extend(['-e', f"{k}={v}"])

    cmd.extend([config.image, 'sleep', 'infinity'])

    try:
        subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=60)
        subprocess.run(['docker', 'start', name], check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
    except Exception as e:
        remove_container(name)
        raise RuntimeError(f"Failed to create/start container: {str(e)}")

    abs_repo = os.path.abspath(repo_path)
    try:
        subprocess.run(['docker', 'cp', f"{abs_repo}/.", f"{name}:/workspace"], check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
    except Exception as e:
        remove_container(name)
        raise RuntimeError(f"Failed to copy repository into container: {str(e)}")

    if not config.allow_root:
        try:
            subprocess.run(['docker', 'exec', '--user', '0:0', name, 'chown', '-R', '1000:1000', '/workspace'], stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
        except Exception:
            pass

    _active_container = name
    return name

def remove_container(name: str):
    """FR-401 & NFR-R1: Remove container on completion, failure or interruption."""
    global _active_container
    try:
        subprocess.run(['docker', 'rm', '-f', name], stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=10)
    except Exception:
        pass
    if _active_container == name:
        _active_container = None

def setup_cleanup():
    """NFR-R1: Interrupt cleanup handler."""
    def handler(signum, frame):
        if _active_container:
            remove_container(_active_container)
        sys.exit(130)

    signal.signal(signal.SIGINT, handler)
    signal.signal(signal.SIGTERM, handler)

def truncate_excerpt(output: str, max_lines: int = 50) -> str:
    """FR-504: Log excerpt of at most 50 lines."""
    lines = output.split('\n')
    if len(lines) <= max_lines:
        return output
    return '\n'.join(lines[-max_lines:])

def execute_step(container: str, step: Step, timeout_seconds: int) -> Step:
    """
    FR-404: Capture stdout, stderr, exit code, duration.
    FR-405: Enforce per-step timeout.
    """
    start_time = time.time()
    cmd = [
        'docker', 'exec',
        '-w', '/workspace',
        container,
        'bash', '-c', step.command
    ]

    try:
        proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout_seconds, text=True)
        duration_ms = int((time.time() - start_time) * 1000)
        output = (proc.stdout or '') + '\n' + (proc.stderr or '')
        step.exit_code = proc.returncode
        step.duration_ms = duration_ms

        if proc.returncode == 0:
            step.status = 'passed'
        else:
            step.status = 'failed'
            step.excerpt = truncate_excerpt(output.strip())
    except subprocess.TimeoutExpired:
        duration_ms = int((time.time() - start_time) * 1000)
        step.status = 'failed'
        step.category = 'timeout'
        step.hint = f"Step exceeded its per-step time limit of {timeout_seconds}s."
        step.duration_ms = duration_ms
        step.excerpt = "Step timed out waiting for process completion."
    except Exception as e:
        duration_ms = int((time.time() - start_time) * 1000)
        step.status = 'failed'
        step.category = 'unknown'
        step.hint = f"Execution failed: {str(e)}"
        step.duration_ms = duration_ms

    return step

def execute_all_steps(container: str, steps: List[Step], config: Config) -> List[Step]:
    """
    FR-403: Execute sequential steps in persistent environment state.
    FR-405: Enforce total-run timeout.
    FR-406: Stop at first failed step by default, marking remainder not-run.
    FR-407: Continue option.
    """
    total_start = time.time()

    # Initialise session state file
    try:
        subprocess.run(['docker', 'exec', container, 'bash', '-c', "echo 'cd /workspace' > /tmp/.session_state.sh"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=10)
    except Exception:
        pass

    for idx, step in enumerate(steps):
        if step.status in ('skipped', 'blocked'):
            continue

        if (time.time() - total_start) > config.timeout_total:
            step.status = 'failed'
            step.category = 'timeout'
            step.hint = f"Total-run timeout of {config.timeout_total}s exceeded."
            for rem in steps[idx+1:]:
                if rem.status == 'not-run':
                    pass
            break

        original_cmd = step.command
        wrapped_cmd = (
            "source /tmp/.session_state.sh 2>/dev/null; "
            f"{original_cmd}; __EXIT=$?; "
            "echo \"cd $(pwd)\" > /tmp/.session_state.sh; "
            "export -p >> /tmp/.session_state.sh 2>/dev/null; "
            "exit $__EXIT"
        )
        step.command = wrapped_cmd
        execute_step(container, step, config.timeout_step)
        step.command = original_cmd

        if step.status == 'failed' and not config.continue_on_failure:
            break

    return steps
