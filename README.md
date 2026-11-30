# README Exam

> Test your README by running its shell commands in a container.

README Exam reads your repository's README, extracts the shell commands from its
fenced code blocks, runs them in a clean Docker container, and reports which
steps pass or fail — with hints about what went wrong.

**No AI.** No external services. No telemetry. Pure deterministic execution.

## Quick Start

```bash
npm install
```

```bash
npm run build
```

```bash
npm test
```

## Usage

### CLI

```bash
npx readme-exam [path]
```

Options:

| Flag | Description | Default |
|------|-------------|---------|
| `--config <file>` | Path to config file | `readme-exam.yml` |
| `--image <name>` | Container image | `ubuntu:24.04` |
| `--timeout-step <s>` | Per-step timeout | `120` |
| `--timeout-total <s>` | Total run timeout | `900` |
| `--network <on\|off>` | Network access | `on` |
| `--format <f>` | Output format: terminal, json, markdown | `terminal` |
| `--out <dir>` | Output directory | `.` |
| `--allow-root` | Run as root in container | `false` |
| `--dry-run` | Parse and plan only | `false` |

### GitHub Action

```yaml
- uses: larpintech/readme-exam@v0
  with:
    path: '.'
    fail-on: 'failed'
```

### Configuration

Create `readme-exam.yml` in your repository root:

```yaml
image: node:20
timeout-step: 60
timeout-total: 600
network: on
skip: [3, 7]
env:
  CI: "true"
```

## How It Works

1. **Parse** — Finds your README and extracts fenced code blocks (bash, sh,
   shell, console, zsh, or unlabelled).
2. **Plan** — Normalises commands: strips `$` prompts, joins backslash
   continuations, removes output lines, detects placeholders.
3. **Safety** — Classifies each step as allowed, blocked, or confirm using
   pattern rules. Destructive commands are blocked automatically.
4. **Execute** — Creates a fresh Docker container, copies your repo in, and
   runs each step sequentially. State (cd, env) persists between steps.
5. **Diagnose** — Failed steps get a category (command-not-found,
   network-error, etc.) and a one-line hint.
6. **Report** — Generates terminal output, `report.json`, `report.md`,
   and `badge.json`.

## Exit Codes

| Code | Meaning |
|------|---------|
| 0 | All allowed steps passed |
| 1 | At least one step failed |
| 2 | Configuration error or no runnable steps |
| 3 | Steps blocked, none failed |
| 4 | Environment error (e.g. Docker unavailable) |

## License

MIT — see [LICENSE](./LICENSE).
