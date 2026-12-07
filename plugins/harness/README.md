# harness

Core Claude Code cost-efficiency plugin consolidating `guards`, `adhd-style`, and `token-ledger`.

- **Built-in prompt trimming (`register.ts`):** Defers rarely-used built-in tools behind `ToolSearch` (`tool.describe`), hides blocked built-in agents from the `Agent` tool listing (`agent.offer`), drops `todo_reminder` attachments (`prompt.attachment`), and enforces `~/.claude/agent-models.json` overrides on `agent.spawn`.
- **I/O & commit guards:** Trims long `Bash`/MCP/handback outputs to 80 lines and 4,000 characters while saving full logs, caps `Read` of large files at 300 lines, soft-blocks redundant unchanged re-reads once with a symbol outline (`read-dedup`, resetting on edits and `PreCompact`), denies `cat` of a lockfile, guards commits against hook skipping or broken checks, and enforces `balanced` worker/scout delegation by default (allows a small single-file tweak `<=1,000` changed chars directly; requires `harness:worker` for larger edits/writes, `>2,000` cumulative chars, or touching a second project file, and requires `harness:context-scout` once main-session lookups hit 20k chars; set `GUARDS_DELEGATE_POLICY=strict` or `selective` to adjust).
- **Hard USD caps, retry-loop breaker, and live `statusLine`:** `cost-guard` stops sessions cleanly (`continue: false`) on `PreToolUse`, `PostToolUse`, or `PostToolUseFailure` when session spend (`CLAUDE_KIT_SESSION_HARD_CAP_USD`, default `$8`), daily spend (`CLAUDE_KIT_DAILY_HARD_CAP_USD`, default `$50`), or consecutive tool failures (`CLAUDE_KIT_MAX_TOOL_ERRORS`, default `5`) hit their cap, emits one-shot budget warnings via `additionalContext`, and reads authoritative spend written by `claude-kit statusline` (`bin/statusline`). Disable with `CLAUDE_KIT_COST_GUARD=0` (or set any cap to `0`).
- **ADHD output style:** Leads with the answer, keeps replies short and scannable, and avoids narration between tool calls to minimize 5x-priced output tokens.
- **Token ledger (`claude-kit ledger`):** Records per-session and per-subagent token use under `~/.cache/token-ledger/sessions/`, prices Anthropic and Bedrock GPT models (`gpt-6.2-sol`, `gpt-6-luna`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`, `claude-fable-5`), and nudges `/handoff` + `/clear` at +75k context growth. `claude-kit ledger analyze` also lists hook denials and the harness's own Stop blocks (both from `~/.cache/guards/hooks.log`) and other plugins' Stop/SubagentStop blocks (from `stop_hook_summary` rows in the Claude Code transcripts, so only while the transcript exists) by hook name for the sessions it covers.

The status line keeps the model and context meter but omits pricing and skips recording the reported USD cost when `ANTHROPIC_BASE_URL` points to a loopback address, regardless of model or port. For local inference on a LAN or behind a custom hostname, set `CLAUDE_KIT_STATUS_LINE_COST=0` in the Claude Code environment. Set it to `1` to keep pricing for a localhost proxy that forwards to a paid provider.

## What bounds Bash output

- **A command that succeeds** is trimmed after it runs (`bash-trim`, a `PostToolUse` hook that replaces the result). So in Claude Code an unbounded `git log`, `git diff` or `find` runs as written, with no denial and no extra turn.
- **A command that fails** is not trimmed: Claude Code gives a `PostToolUseFailure` hook no way to replace the result, and cuts it to about 10,000 characters itself. For a verbose check that may fail, the session rules name `bin/compact-run`, which prints a short summary and keeps the full log and the exit status.
- **Other hosts** (pi, OpenCode, Crush and Qwen Code) still get the denial for an unbounded `git log`, `git diff` or `find`, since the trim is not known to run there.

## Session rules

`SessionStart` adds about 1,500 characters of rules: when to delegate, to run checks itself, and the two rules whose guards would otherwise cost a turn on the first attempt (check what a reply names, and the one-line commit message). `GUARDS_UNCHECKED_GUARD=0` or `GUARDS_COMMIT_MESSAGE_GUARD=0` turns a guard off and leaves its rule out.
