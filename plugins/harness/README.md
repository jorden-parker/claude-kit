# harness

Core Claude Code cost-efficiency plugin consolidating `guards`, `adhd-style`, and `token-ledger`.

- **Built-in prompt trimming (`register.ts`):** Defers rarely-used built-in tools behind `ToolSearch` (`tool.describe`), hides blocked built-in agents from the `Agent` tool listing (`agent.offer`), drops `todo_reminder` attachments (`prompt.attachment`), and enforces `~/.claude/agent-models.json` overrides on `agent.spawn`.
- **I/O & commit guards:** Caps unbounded `git log`/`diff`/`find` at 150 lines, trims long `Bash`/MCP/handback outputs while saving full logs, caps `Read` of large files at 300 lines, guards commits against hook skipping or broken checks, and supports selective delegation to cheaper agents (`harness:context-scout`, `harness:worker`, `harness:web-researcher`, `harness:reviewer`, `harness:planner`, `harness:generalist`).
- **ADHD output style:** Leads with the answer, keeps replies short and scannable, and avoids narration between tool calls to minimize 5x-priced output tokens.
- **Token ledger (`claude-kit ledger`):** Records per-session and per-subagent token use under `~/.cache/token-ledger/sessions/`, prices Anthropic and Bedrock GPT models (`gpt-6.2-sol`, `gpt-6-luna`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`, `claude-fable-5`), and nudges `/handoff` + `/clear` at +75k context growth. `claude-kit ledger analyze` also lists hook denials (from `~/.cache/guards/hooks.log`) and Stop/SubagentStop blocks (from `stop_hook_summary` rows in the Claude Code transcripts) by hook name for the sessions it covers.
