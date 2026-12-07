# agent-models

A terminal UI for choosing which model each of this repo's subagents (`plugins/*/agents/*.md`) runs on.

## Run

    claude-kit agent-models

`claude-kit update` puts `claude-kit` on the PATH. It builds on first run and works from any folder. From source instead: `cd agent-models && go run .`

Flags: `-repo <path>` (default: the folder above the working directory that holds `.claude-plugin/marketplace.json`), `-file <path>` (override the saved choices file), `-list` (print agents, models and any discovery note, then exit), `-ollama` (pick from installed local Ollama models).

Keys: enter opens an agent and then saves the highlighted model, `/` filters, esc goes back without saving, q or ctrl+c quits.

## Saved choices

A JSON object `{ "<plugin>:<agent name>": "<model>" }` in `~/.claude/agent-models.json`, written atomically with sorted keys. Choosing "Agent default" removes the key. Unknown keys in the file are kept.

## Available models

### Ollama sessions

Run `claude-kit agent-models -ollama`, open `harness:context-scout` (or any other listed agent), and pick an installed model. Add `-list` to see the catalog without opening the picker. This uses Ollama at `127.0.0.1:11434`, skips cloud entries, and does not download or start a model. Use a tool-capable model for agents that need to read files or run checks.

Choices go into `~/.claude/agent-models-ollama.json`. The harness uses them only when Claude Code is already pointed at local Ollama on port 11434, for example in a session started with `ollama launch claude --model <main-model>`. Other sessions keep their existing model choices. The picker does not change the main model or mix Ollama subagents into a cloud Claude session.

In these sessions, the harness blocks Claude Code model turns unless Ollama lists the requested model as installed and local. That includes subagents and model fallbacks; if Ollama is unavailable, the check refuses the turn instead of falling back to a paid model. This is a model-routing guard, not a network sandbox for shell commands or external tools.

### Other sessions

Aliases (`sonnet`, `opus`, `haiku`, `fable`), then pinned ids from the `ANTHROPIC_*MODEL*` variables and `model` / `availableModels` in `~/.claude/settings.json`, then discovered ids, sorted. The environment is the process env plus the `env` object of `~/.claude/settings.json` for keys the process lacks.

- Bedrock (`CLAUDE_CODE_USE_BEDROCK` 1/true): runs the `aws` CLI (`list-inference-profiles` for SYSTEM_DEFINED and APPLICATION, `list-foundation-models --by-provider anthropic`) and keeps Anthropic entries.
- Vertex or Foundry: no discovery.
- Otherwise, with `ANTHROPIC_API_KEY` or `ANTHROPIC_AUTH_TOKEN`: pages through `<ANTHROPIC_BASE_URL or https://api.anthropic.com>/v1/models`.

A discovery failure is shown as a dim note and never stops the program.
