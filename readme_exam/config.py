"""
Configuration Module
FR-801 to FR-806
"""
import os
import yaml
from typing import Tuple, List, Dict, Any, Optional
from .models import Config

CONFIG_FILENAME = 'readme-exam.yml'

KNOWN_FIELDS = {
    'image', 'timeout-step', 'timeout-total', 'network', 'skip',
    'env', 'languages', 'report-link', 'allow-root', 'continue-on-failure',
    'memory-limit', 'cpu-limit'
}

def load_config(target_dir: str, config_path: Optional[str] = None) -> Tuple[Config, List[str]]:
    """
    FR-801: Work with no configuration file.
    FR-802: Read optional settings from readme-exam.yml and validate against schema.
    FR-803: Invalid configuration produces clear error naming field, exits code 2.
    """
    errors: List[str] = []
    file_path = config_path if config_path else os.path.join(target_dir, CONFIG_FILENAME)
    data: Dict[str, Any] = {}

    if os.path.exists(file_path):
        try:
            with open(file_path, 'r') as f:
                content = yaml.safe_load(f)
                if content is not None:
                    if isinstance(content, dict):
                        data = content
                    else:
                        errors.append("Configuration file is not a valid YAML dictionary.")
        except Exception as e:
            errors.append(f"Failed to parse {file_path}: {str(e)}")

        for key in data.keys():
            if key not in KNOWN_FIELDS:
                errors.append(f'Unknown configuration field: "{key}"')

        if 'image' in data and not isinstance(data['image'], str):
            errors.append('Field "image" must be a string.')
        if 'timeout-step' in data:
            v = data['timeout-step']
            if not isinstance(v, (int, float)) or v < 1 or v > 3600:
                errors.append('Field "timeout-step" must be a number between 1 and 3600.')
        if 'timeout-total' in data:
            v = data['timeout-total']
            if not isinstance(v, (int, float)) or v < 1 or v > 7200:
                errors.append('Field "timeout-total" must be a number between 1 and 7200.')
        if 'network' in data and data['network'] not in ('on', 'off'):
            errors.append('Field "network" must be "on" or "off".')
        if 'skip' in data:
            v = data['skip']
            if not isinstance(v, list) or not all(isinstance(x, int) and x >= 1 for x in v):
                errors.append('Field "skip" must be a list of positive integers.')
        if 'env' in data and not isinstance(data['env'], dict):
            errors.append('Field "env" must be an object/dict.')

        if errors:
            return Config(), errors

    cfg = Config()
    if 'image' in data:
        cfg.image = str(data['image'])
    if 'timeout-step' in data:
        cfg.timeout_step = int(data['timeout-step'])
    if 'timeout-total' in data:
        cfg.timeout_total = int(data['timeout-total'])
    if 'network' in data:
        cfg.network = str(data['network'])
    if 'skip' in data:
        cfg.skip = [int(x) for x in data['skip']]
    if 'env' in data:
        cfg.env = {str(k): str(v) for k, v in data['env'].items()}
    if 'languages' in data:
        cfg.languages = [str(x) for x in data['languages']]
    if 'report-link' in data:
        cfg.report_link = bool(data['report-link'])
    if 'allow-root' in data:
        cfg.allow_root = bool(data['allow-root'])
    if 'continue-on-failure' in data:
        cfg.continue_on_failure = bool(data['continue-on-failure'])
    if 'memory-limit' in data:
        cfg.memory_limit = str(data['memory-limit'])
    if 'cpu-limit' in data:
        cfg.cpu_limit = str(data['cpu-limit'])

    return cfg, []

def merge_cli_options(config: Config, cli_opts: Dict[str, Any]) -> Config:
    """FR-806: Command-line options override configuration values."""
    for k, v in cli_opts.items():
        if v is not None and hasattr(config, k):
            setattr(config, k, v)
    return config
