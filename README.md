# claude-kit

A Claude Code plugin marketplace. Each plugin is one self-contained piece;
install any of them on its own. Sync scripts install the same plugins into
[Qwen Code, pi](#qwen-code-and-pi), [OpenCode](#opencode), [Crush](#crush) and
[Codex](#codex).

## Plugins

| Plugin                                        | What it does                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------- |
| [harness](plugins/harness/)                   | Cost-efficient core: defers noisy built-in tools, hides blocked agents, bounds reads (300 lines) and Bash/MCP/handback outputs, adds concise ADHD output style, guards commits, and records per-session token cost via `claude-kit ledger`. |
| [verify](plugins/verify/)                     | Unified coding guardrails: pre-edit comment, naming, and TDD checks, shared Bash verification cache, fallow commit/push gate, and bounded finish checks. |
| [memory](plugins/memory/)                     | Session continuity and notes: `/handoff` (Haiku-first recaps), `/project-note` and `/project-notes` (categorised notes and zero-token folder audits), and `/tidy-notes` (zero-token note formatting). |
| [planner](plugins/planner/)                   | `/small-plans`: splits work into small self-contained plans built by Haiku workers and reviewed by Sonnet. |
| [prompt-optimizer](plugins/prompt-optimizer/) | `/optimize` rewrites a draft prompt with repo context and fills it into the composer. |
| [draft-pr](plugins/draft-pr/)                 | `/draft-pr`, `/draft-pr-review`: drafts in the browser, posted only when you click.   |
| [root-cause](plugins/root-cause/)             | `/root-cause`, with `fix` and `plan` routes: finds and proves the root cause of an error from a screenshot, a pasted message or a failing command with Matt Pocock's `diagnosing-bugs` method, running every check itself, then fixes a small cause in the session or saves a larger fix as a small plan. |
| [ui-design](plugins/ui-design/)               | `/ui-design`, with `new`, `redesign`, `audit`, `apply`, `fix` and `gallery` modes: mockups in the project's own theme, opened in the browser, a consistency audit, fixes for its findings, and a gallery of every saved design and audit. |

## Saved notes

memory and planner save Markdown, and they follow one layout. Brainstorm plans
come from the retired brainstorm plugin; nothing writes them now, but the notes
viewer and `/project-notes audit` still read the ones you have:

| Kind | Saved at | Name |
| --- | --- | --- |
| Handoffs | `~/.local/share/handoffs/<project>/` | `NNN-<slug>.md` |
| Project notes | `~/.local/share/project-notes/<project>/<category>/` | `YYYY-MM-DD-<slug>.md` |
| Small plans | `~/.local/share/small-plans/<project>/<YYYY-MM-DD-HHMM-slug>/` | `NN-<slug>.md` |
| Brainstorm plans | `~/.local/share/brainstorm/<project>/plans/plan-YYYY-MM-DD-HHMM/` | `NN-<slug>/plan.md` |

- `<project>` is the name of the folder that holds the repository, shared by its git worktrees, or the working folder's name outside git. A session in a Claude Code worktree that git no longer knows (`<repo>/.claude/worktrees/<name>`) still files under `<repo>`
- Small plans used to live in `~/.claude/small-plans`; `claude-kit update` moves that folder to `~/.local/share/small-plans` after its plugin updates, and leaves any project that already has a folder there in place.
- Handoffs, project notes and brainstorm plans used to live under `~/.claude/` too; `claude-kit update` moves `~/.claude/handoffs`, `~/.claude/project-notes` and `~/.claude/brainstorm` to `~/.local/share/` the same way, and skips a folder whose `HANDOFFS_DIR`, `PROJECT_NOTES_DIR` or `BRAINSTORM_DIR` is set.
- `/project-notes audit` finds notes, handoffs, plans and brainstorms saved under a worktree's or other folder's name and moves them under the repository's name
- A slug is the title in lowercase letters, digits and hyphens, 60 characters at most
- Handoffs, project notes and small plans start with front matter: `title`, `project`, `created` (UTC), then the fields of their kind. The title is a short name of the work
- Titles are in title case: `/tidy-notes apply` rewrites them in the files and the notes viewer shows them the same way. Abbreviations and product names take the casing in a terms list (`API`, `GitHub`, `macOS`), and code in backticks, file names, paths, flags and lowercase hyphenated names such as `claude-kit` are left as written. Your own commands and product names go in `~/.config/claude-kit/title-terms.txt` (override with `TITLE_TERMS_FILE`), one per line in the casing they should keep: `/tidy-notes terms` asks about each word that looks like a name or an abbreviation and adds your answers there
- Hyphenated project names are in backticks: `/tidy-notes apply` wraps every lowercase hyphenated project folder name, and every lowercase hyphenated name in the terms file, wherever it stands bare in a saved note. `/tidy-notes terms` asks about hyphenated words the notes backtick only sometimes
- Brainstorm plans keep their own format, a `# Plan:` heading with `- Status:` lines, an `index.md` per run and step files
- One local web page shows all four, picked from its sidebar: run `claude-kit notes` in a terminal (see [Notes viewer](#notes-viewer))

## Agent models

`claude-kit agent-models` is a terminal UI for choosing which model each of this repo's subagents runs on. It runs from a terminal, from any folder, and saves the choices to `~/.claude/agent-models.json`.

```
claude-kit agent-models           # pick a model per agent
claude-kit agent-models -list     # print agents and models, then exit
```

- It is a Go program, built on first run and again after it changes, so it needs Go: `brew install go`
- It reads the agents of the checkout `claude-kit` runs from; `-repo <path>` picks another

## Notes viewer

`claude-kit notes` serves one local web page with every handoff, project note, small plan and brainstorm plan, picked from its sidebar. It runs from a terminal, not inside a session.

```
claude-kit notes                  # opens http://127.0.0.1:47618
claude-kit notes small-plans      # opens on one section: handoffs, project-notes, small-plans or brainstorm
```

- It is a Go program, built on first run and again after the viewer changes, so it needs Go: `brew install go`
- Every note and plan has Edit and Delete buttons. A small plan set's heading adds a plan to the set or deletes the whole set. Each delete asks first and can't be undone
- A small plan or brainstorm plan has a Status menu beside its buttons: pending, in progress, done or blocked. It rewrites the plan's status line and the set's `index.md`
- Drag the sidebar's right edge to resize it, or double-click the edge to fit the longest title in the section, closed folders included. A narrow window shows a narrower sidebar, so the note always keeps 600px
- Folders start closed, and the page reopens the note read last
- The editor's Project field moves a handoff, project note or small plan to another project. A handoff takes the next free number there, a project note gets `-2` when its name is taken, and a small plan keeps its set and number (refused if that number is taken). Brainstorm plans don't move: each run's `index.md` lists its plans
- A project heading's pencil renames that project's folder in every section and rewrites each note's `project:` line. It is refused when the name is empty, the same, has characters other than letters, digits, `.`, `-` and `_`, or is already taken in any section. Sessions in a repo still write to the folder named after the repo, so rename the repo folder too or new notes land under the old name
- A save is refused, with every problem listed, unless the text follows its section's format. The rules live in `noteFormats` in `notes-viewer/note_format.go` and match what each plugin writes:
  - All: a title of up to 100 characters with a letter or digit, and a body that isn't empty
  - Handoffs, project notes and small plans: front matter of `name: value` lines with `title`, `project` and an ISO `created`. `project` matches the project folder
  - Handoffs also need `cwd`. Project notes need a `category` (fact, finding, decision, reference or debugging) that matches its folder; debugging notes need the six `##` sections the project-notes plugin asks for
  - Small plans: `set`, `order`, `kind` and `status` as small-plans writes them, `order` matching the file number, `depends_on` naming earlier plans, `## Goal`, `## Context`, `## Steps` (1 to 6 numbered), `## Check` (a command in backticks) and `## Review`, and none of the banned vague phrases outside code fences
  - Brainstorm plans: a `# Plan: <title>` first line, a `- Status:` line, `## Context`, `## Steps`, and no banned phrases
- The server only writes files that match a section's note layout, and refuses requests from other hosts or origins. It listens on `127.0.0.1`, port `47618`; `CLAUDE_NOTES_PORT` picks another, `CLAUDE_NOTES_NO_OPEN=1` skips opening the browser
- If it is already running, `claude-kit notes` opens the same page again. `Ctrl+C` stops it
- The Token use section lists each project's token use from token-ledger's `~/.cache/token-ledger/sessions/`, with a bar against the biggest project and a table of its sessions. It is read-only; `TOKEN_LEDGER_DIR` reads another folder
- The page reloads the notes when you come back to its tab. Raw HTML in a note is not rendered
- It serves `index.html` from the checkout and reloads the page whenever that file is saved. Go changes still need `Ctrl+C` and a rerun

## Set up and update

`claude-kit` is the one command for everything outside a session:

```
claude-kit update                              # set up this machine and update everything
claude-kit profile coding|ui|planning|notes    # pick the plugins for the project in the current folder
claude-kit doctor                              # compare checkout and installed plugin versions
claude-kit notes [section]                     # browse saved notes (see Notes viewer)
claude-kit agent-models [-list]                # pick each subagent's model (see Agent models)
claude-kit ledger [verify|analyze|...]         # the token ledger from the harness plugin
```

On a machine with only the marketplace, run or link `~/.claude/plugins/marketplaces/claude-kit/claude-kit` instead.

`claude-kit update` sets up a machine and brings every installed claude-kit plugin up to date in one run. A plugin retired into another one (guards, tdd, handoff, brainstorm and the rest) is replaced by the plugin that took it over, in the same scope. A plugin that is not installed yet is installed with `claude plugin install <plugin>@claude-kit --scope user`. The one exception is a plugin added to claude-kit after your install, which today is `root-cause`: the update installs it for your user, once. Each plugin update is recorded as a fix, so `claude-kit ledger verify` can compare sessions before and after it. The first run, by its path, links it onto the PATH; after that `claude-kit update` works from any terminal:

```
~/src/claude-kit/claude-kit update
```

1. Pulls this checkout (`git pull --ff-only`). When the pull changes `claude-kit` itself, the new script takes over the run
2. Adds the claude-kit marketplace from this checkout if Claude Code does not have it yet
3. Updates the claude-kit marketplace
4. Updates every installed claude-kit plugin in its own scope
5. Installs `root-cause` for your user when harness is installed and root-cause is not, in any scope. A `diagnose` plugin, its first name, is replaced by it like any retired plugin. It does this once and records it in `~/.local/share/claude-kit/added-plugins` (`CLAUDE_KIT_STATE_DIR` picks another folder), so a plugin you uninstall afterwards stays uninstalled
6. Runs `./sync-qwen`, `./sync-pi`, `./sync-opencode`, `./sync-crush` and `./sync-codex`, each only when its tool (`qwen`, `pi`, `opencode`, `crush`, `codex`) is on the PATH. Each installs every plugin for your user. The tools it did not find are named in one line, so a missing sync shows. A checkout that still has a `.pi/settings.json` from the old project-level setup is reported as a failure, with the folder to delete
7. Links `claude-kit` into `~/.local/bin` (`CLAUDE_KIT_LINK_DIR` picks another folder); a real file already at that path is left alone. It removes the `claude-kit-update`, `claude-kit-doctor`, `claude-notes`, `claude-agent-models` and `claude-ledger` links from before the rename

It needs `git`, `claude` and `jq` on the PATH, plus `rsync`, `bun` and `node` when it syncs another tool. A failed pull, update or sync does not stop the others; the run ends by naming each failure and exits 1. A sync prints its output only when it fails. Start a new Claude Code session afterwards to load the updated plugins.

`claude-kit doctor` prints each claude-kit plugin's version in this checkout beside the version Claude Code has installed (from `claude plugin list --json`), marks each `ok`, `stale` or `not installed`, and exits 1 when any is stale.

### Plugin profiles

Use `claude-kit profile coding|ui|planning|notes` in a project to load the plugins it needs. `code` aliases `coding`; `web` aliases `ui`.

- Every profile keeps `harness` and `memory`.
- Coding adds `verify`, `draft-pr` and `root-cause`.
- UI adds those plus `ui-design`, Vercel and frontend-design.
- Planning adds `planner`, `prompt-optimizer` and `root-cause`.
- Notes keeps only `harness` and `memory`.

Profiles explicitly toggle every claude-kit plugin in `.claude/settings.local.json`, preserve unrelated settings and plugins, and perform no updates. Start a new session to load the selected profile. Plugin updates do not apply a profile or change your model mappings automatically.

See [cost comparison](docs/cost-comparison.md) for provider-aware accounting, selective delegation, planning levels, verification reuse and the live harness trimming check.

## Install

On any machine:

```
claude plugin marketplace add jorden-parker/claude-kit
claude plugin install <plugin>@claude-kit --scope user
```

On the dev machine, add the local checkout instead, so edits apply after
`/reload-plugins`:

```
claude plugin marketplace add ~/src/claude-kit
claude plugin install <plugin>@claude-kit --scope user
```

Other machines pick up pushed changes with
`claude plugin marketplace update claude-kit`.

To remove the marketplace and every plugin from it:

```
claude plugin marketplace remove claude-kit
```

## Qwen Code and pi

`./sync-qwen` installs the plugins into [Qwen Code](https://github.com/QwenLM/qwen-code)
and `./sync-pi` into [pi](https://github.com/earendil-works/pi). Run one again after
any change here.

```
./sync-qwen              # every plugin
./sync-qwen memory verify   # only these
./sync-pi                # every plugin with a register.ts module or command hooks, for your user
./sync-pi --local        # for the project in the current folder only
```

Both need `jq`, `rsync`, `bun` and `node`, plus `qwen` or `pi`. `QWEN_HOME` overrides
`~/.qwen` and `PI_CODING_AGENT_DIR` overrides `~/.pi/agent`. Checked against `qwen`
0.25.0 and `pi` 0.87.1.

### How register.ts plugins run there

Neither tool can load `register.ts`, Claude Code's plugin-module API. `plugin-host/`
runs the unchanged module with a stand-in engine (real files, processes and a JSON
store) and offers what it registers to each tool in the form that tool loads:

| | Qwen Code | pi |
| --- | --- | --- |
| Tools | an MCP server, declared in the extension's `.mcp.json` | a pi extension that calls `pi.registerTool` |
| Slash commands | `commands/<name>.md` | the same pi extension, which calls `pi.registerCommand` |
| Store | `~/.qwen/claude-kit-store/<plugin>.json` | `~/.pi/agent/claude-kit-store/<plugin>.json` |

- Tools keep their Claude Code names, such as `mcp__ui-design__render_design`,
  so the skills call them unchanged.
- Each registered command also becomes a tool, `mcp__<plugin>__run_<command>`. In
  Qwen Code the generated slash command tells the model to call it with the arguments
  and to do what the reply says, so the command's real logic runs.
- In pi a slash command runs at once, with no model turn, so it works with any model,
  including a local one that calls no tools. Its reply shows as a notification, a
  prompt it fills goes into pi's editor, and a prompt it submits is sent to the
  model. Only a command that needs the model's own words, `/handoff save`, sends its
  `prompts/<name>.md` text to the model instead. A plugin with no extension, such as
  `prompt-optimizer`, keeps its commands as pi prompt templates.
- To word a command yourself, add `portable-commands/<name>.md` to the plugin, with
  `{{args}}` where the arguments go. It replaces the generated command on both tools.
  `memory` does this for `/handoff` because the model writes the recap itself, and
  `prompt-optimizer` because `/optimize` is only a prompt there.
- A picker, such as the plan set list of `/small-plans` or the
  handoff list of `/handoff resume`, asks its question in the tool's own prompt: an
  MCP elicitation in Qwen Code, and a select dialog (`ctx.ui.select`) in pi. In pi
  the dialog opens as soon as the command is entered; in Qwen Code it opens when the
  model calls the command's tool. Where the tool cannot ask, as in a headless run,
  nothing is picked and the command says so; `/handoff resume` takes the latest
  handoff there.
- In pi, a command's subcommands are suggested after its name, such as `save`, `list`
  and `resume` after `/handoff `. Each pi command answers `getArgumentCompletions`
  from the plugin's `prompt.autocomplete` hook. Qwen Code shows the argument hint
  only.
- Left in Claude Code, because neither tool has a place for them: panes, toasts, and
  starting a new session from a command. Filling the composer works in pi only. A
  plugin's start-up host commands do not run either.

### What each script installs

`sync-qwen` uninstalls each earlier sync and installs it fresh, since
`qwen extensions update` skips local plugins whose version did not change. Qwen Code
reads `.claude-plugin/plugin.json` itself and converts skills, agents, hooks and MCP
servers on install.

- **Hook and skill plugins** (`verify`) are installed as they are. Hooks that read
  Claude Code's transcript format may never block in Qwen Code; the script warns for
  each.
- **register.ts plugins** (`harness`, `memory`, `planner`, `prompt-optimizer`,
  `draft-pr`, `ui-design`, `root-cause`) are installed with their MCP server and commands. Their
  `hooks/hooks.json` is dropped, command hooks included, so Qwen Code does not warn
  about an invalid `modules` hook event.
- **Output styles** (harness's ADHD style) are copied to `~/.qwen/output-styles/`,
  since Qwen Code drops them on install. Pick one with `/output-style`.

`sync-pi` builds each register.ts plugin and each plugin with Claude Code command
hooks as a local pi package under `~/.pi/agent/claude-kit/<plugin>/` and adds it with
`pi install`. pi has no output styles or subagents, so `/small-plans build` cannot
delegate there.

### How command hooks run in pi

pi has no hook config, so `plugin-host/pi-hooks.ts` runs a plugin's unchanged
`hooks/hooks.json` command hooks inside a pi extension, `pi-hooks-extension.js`. Each
hook gets Claude Code's stdin JSON (`session_id`, `cwd`, `hook_event_name`,
`tool_name`, `tool_input`, `tool_response`, `transcript_path`), and runs with
`CLAUDE_PLUGIN_ROOT` and `CLAUDE_PROJECT_DIR` set.

| Claude Code hook | pi event | What the bridge does |
| --- | --- | --- |
| `SessionStart` | `session_start`, injected by `before_agent_start` | stdout and `additionalContext` reach the first prompt |
| `PreToolUse` | `tool_call` | exit 2 or a deny decision blocks; `additionalContext` is added to that call's result |
| `PostToolUse` | `tool_result` | exit 2 or `decision: "block"` feeds the reason back; `updatedToolOutput` replaces the text |
| `Stop` | `agent_before_settle` | exit 2 or a block decision asks for one more turn, and the follow-up sets `stop_hook_active` |

- Tool names and inputs take Claude Code's shape: `bash` is `Bash`, `edit` is `Edit`
  with `old_string`/`new_string` joined over all its edits, `read` is `Read`, `find` is
  `Glob`, and paths become absolute `file_path`.
- `transcript_path` is a temporary Claude Code-style JSONL of the current branch, with
  user prompts and tool calls. It has no tool results, and bash commands do not count
  as edits.
- `SubagentStop` has no pi event and is skipped. `updatedInput` and `ask` decisions are
  not reproduced. Matching hooks run in parallel and every one runs, even after another
  blocks. When several replace a tool's output, the last replacement wins.

`./sync-pi --local` builds the packages under `.pi/claude-kit/` of the current folder
and lists them in its `.pi/settings.json`, so only that project gets them. Use it
instead of the user-level sync, never with it: pi loads both copies of a plugin, the
project's first, and then refuses the user's copy because its tools have the same
names (`Tool "mcp__memory__run_handoff" conflicts with ...`). The project's copy,
however old, is the one that runs. This repository no longer carries a
`.pi/settings.json` for that reason; `claude-kit update` keeps the user-level packages
current. Run `./sync-pi --local` again after changing a plugin. pi
asks you to trust the project before it loads them.

`qwen extensions link` does not work here: it wants a `qwen-extension.json` in the source folder.

### OpenCode

`./sync-opencode` installs the plugins into [OpenCode](https://opencode.ai), for your
user. `./sync-opencode memory verify` syncs only those. It needs `opencode`, `jq`, `rsync`,
`bun` and `node`. `OPENCODE_CONFIG_DIR` overrides `~/.config/opencode`.

- **Skills, commands and agents** are copied to `skills/`, `commands/` and `agents/`
  of the config folder. Claude Code tool names such as `mcp__memory__run_handoff`
  become OpenCode's `memory_run_handoff`. Agents become subagents: the Claude-only
  `model` is dropped, and a `tools` list becomes `edit`, `bash` and `webfetch` denials.
- **register.ts plugins** run as an MCP server, built like Qwen Code's and declared in
  `opencode.json` under `mcp.servers` (directly under `mcp` for OpenCode 1.x). The
  store is `~/.config/opencode/claude-kit-store/<plugin>.json`.
- **Command hooks** (`harness` and `verify`) run through one plugin file each, `plugins/claude-kit-<plugin>-hooks.js`. This needs
  OpenCode 2 or later; on 1.x the script reports them as not ported.
- **Output styles** (harness's ADHD style) are listed under `instructions` in `opencode.json`,
  without their frontmatter. The style is always on; OpenCode cannot switch it.
- `claude-kit/<plugin>.files` records what each sync wrote. The next sync deletes those
  files first, and a full sync removes plugins that left the repo. A file it did not
  write is never overwritten: that plugin fails until you move the file away.
- `opencode.jsonc` is never rewritten, since it may hold comments; rename it to
  `opencode.json` or add the MCP server and instructions by hand.

#### How command hooks run in OpenCode

`plugin-host/opencode-hooks.ts` runs a plugin's unchanged `hooks/hooks.json` command
hooks inside an OpenCode server plugin. Each hook gets the same stdin JSON and
environment as in pi, described above.

| Claude Code hook | OpenCode hook | What the bridge does |
| --- | --- | --- |
| `SessionStart` | `context`, the first time a session calls the model | stdout and `additionalContext` are added to the system prompt of every model call |
| `PreToolUse` | `execute.before` | exit 2 or a deny decision fails that call with the reason; `additionalContext` is added to that call's result |
| `PostToolUse` | `execute.after` | exit 2 or `decision: "block"` feeds the reason back; `updatedToolOutput` replaces the text |
| `Stop` | `experimental.idle` | exit 2 or a block decision sends the reason as input, and the next stop sets `stop_hook_active` |

- Tool names and inputs take Claude Code's shape: `shell` is `Bash`, `read` is `Read`,
  `write` is `Write`, `edit` is `Edit` with `old_string`/`new_string`, `subagent` is
  `Agent`, and `path` becomes an absolute `file_path`. A `patch` call becomes one
  `Write` for each added file and one `Edit` for each updated file.
- `transcript_path` is a temporary Claude Code-style JSONL with user prompts and tool
  calls. It has no tool results, so harness's lookup budget never fills there.
- `SubagentStop` has no OpenCode hook and is skipped. `SessionStart` and `Stop` hooks do
  not run for a subagent's session. `updatedInput` and `ask` decisions are not reproduced.
- A mistake inside the bridge is logged and never blocks a tool call.
- The bridge is written against the OpenCode 2.3.2 source and tested against a stand-in
  for its plugin API. It has not been run inside OpenCode yet.

### Crush

`./sync-crush` installs the plugins into [Crush](https://github.com/charmbracelet/crush),
for your user. `./sync-crush memory verify` syncs only those. It needs `crush`, `jq`,
`rsync`, `bun` and `node`. `CRUSH_GLOBAL_CONFIG` overrides `~/.config/crush`. The
generated config was loaded with `crush` 0.96.1.

- **Skills and commands** are copied to `skills/` and `commands/` of the config folder.
  A command shows in the commands palette as `user:<name>` and asks for `ARGUMENTS`.
  Claude Code tool names such as `mcp__memory__run_handoff` become Crush's
  `mcp_memory_run_handoff`.
- **register.ts plugins** run as an MCP server, built like Qwen Code's. The store is
  `~/.config/crush/claude-kit-store/<plugin>.json`.
- **Rules and output styles** (`context/*.md`, `output-styles/*.md`) are added as
  context files with `option context-path`, without frontmatter. They are always on.
- **Agents** are left out, since Crush has no user-defined subagents. `/small-plans build`
  cannot delegate there.
- Each plugin gets one config fragment, `claude-kit/<plugin>.crushrc`, and
  `claude-kit/crushrc` sources them all. Your own `crushrc` gets one line that sources
  that file when it exists. Nothing else in `crushrc` or `crush.json` is changed.
- `claude-kit/<plugin>.files` records the skills and commands each sync wrote, with the
  same rules as for OpenCode: a file the script did not write is never overwritten.

#### Which hooks run in Crush

Crush runs hooks before a tool call and at no other time. A plugin lists the hooks that
can run there in `portable-hooks/crush.json`, in the format of `hooks/hooks.json` with
`PreToolUse` as the only event. `plugin-host/crush-hooks.ts` runs them: `bash` is `Bash`,
`view` is `Read`, `edit` and `multiedit` are `Edit`, `write` is `Write`. There is no
`transcript_path`.

| Plugin | Runs in Crush | Stays in Claude Code |
| --- | --- | --- |
| `harness` | the Bash, commit-message, commit and Read guards | output trim, reviewer and delegation guards, opt-in browser check, the token ledger |
| `verify` | the comment, naming and test-first checks, which refuse the edit before it lands, and the fallow gate on commit and push | recording test runs, the TDD green, naming review and verification gates at finish |

### Codex

`./sync-codex` installs the plugins into [Codex](https://github.com/openai/codex) as a
local marketplace under `~/.codex/claude-kit/`, then adds each one with
`codex plugin add <plugin>@claude-kit`. T3 Code picks them up when it uses the same
Codex home. It needs `codex`, `jq`, `rsync`, `bun` and `node`. `CODEX_HOME` overrides
`~/.codex`.

- Each plugin gets a `.codex-plugin/plugin.json`. Skills are copied as they are.
- **Commands become skills** named `<plugin>-<command>`, such as `memory-handoff`,
  with the command's own description.
- **Rules and output styles** (verify's `context/*.md`, harness's ADHD style) become
  skills too, so Codex loads them when they are relevant instead of always.
- **register.ts plugins** run as an MCP server declared in `.mcp.json`. The store is
  Codex's `PLUGIN_DATA` folder.
- **Command hooks** are kept as `hooks/hooks.json`, since Codex reads Claude Code's hook
  format. Agents are not ported.
- A full sync removes plugins that left the repo with `codex plugin remove`.

## Design Studio

A standalone tool, outside any Claude Code session. It writes fresh UI mockups
with a local Qwen model and renders them with the ui-design plugin's own tools.

```
design-studio/cli.ts "Onboarding screen for a recipe app" --variants 2 --size 9b --project ~/src/my-app
```

- It opens a monitor page in the browser: the steps, every model call with its
  token counts and speed, and the model's output as it is written. The same
  steps print in the terminal. `--no-open` leaves the browser alone.
- The model is the claude-lite size you name with `--size`, or claude-lite's
  default. `CLAUDE_LITE_HOME` overrides `~/src/claude-lite`. The size's model
  must already be built (`cl ollama <size>`).
- The project's saved theme (`.claude/ui-design/theme.json`) is reused. With
  none, the studio writes a starter theme from a ui-ux-pro-max palette.
- Each variant follows one ui-ux-pro-max direction. `UI_UX_PRO_MAX_HOME`
  overrides `~/.claude/skills/ui-ux-pro-max`.
- The plugin's `render_design` checks the variants. A refusal goes back to the
  model, twice at most; a variant still refused is dropped.
- The design page lands in `<project>/.claude/ui-design/` and opens in the
  browser. Needs `bun`, `python3` and a running Ollama. Tests: `bun test design-studio`.

## Layout

```
.claude-plugin/marketplace.json   lists every plugin and its folder
plugins/<name>/                   one plugin: its own plugin.json, README, package.json scripts and tests
plugin-host/                      runs register.ts plugins and command hooks outside Claude Code (engine, MCP server, hook bridges, build)
notes-viewer/                     claude-kit notes: the local web page for saved notes (Go)
agent-models/                     claude-kit agent-models: the terminal UI that picks each subagent's model (Go)
design-studio/                    standalone tool: fresh mockups from a local Qwen model, with a live monitor page
sync-qwen, sync-pi, sync-opencode, sync-crush, sync-codex   install the plugins into Qwen Code, pi, OpenCode, Crush and Codex
claude-kit update                 sets up the marketplace, updates every installed claude-kit plugin, syncs the other tools
claude-kit profile <name>         turns plugins on or off for the project in the current folder
claude-kit notes, agent-models, ledger   run the notes viewer, the agent model picker and the token ledger
claude-kit doctor                 compares each plugin's checkout version with the installed one
claude-kit-update                 hands over to claude-kit update, for checkouts pulled from before the rename
check                             runs every test suite; --staged runs only staged ones (the pre-commit hook); --changed-since <rev> runs only the ones changed since that commit (CI); fails when a plugin changed since origin/main without a version bump
```

## Rules for plugins

- A plugin never imports, reads or calls another plugin's files. Each is
  installed as a copy of its own folder.
- Code needed by two plugins is copied, not shared. `.fallowrc.json` lists the
  deliberate copies.
- A plugin works when every other plugin is missing.
- To add a plugin: create `plugins/<name>/` with `.claude-plugin/plugin.json`,
  then add an entry to `.claude-plugin/marketplace.json` and a row to the
  plugin table at the top. `tests/repository.test.sh` fails when either is
  missing, and when the two copies of `turn-edits-lib.sh` differ.
- A hook that needs only the tool call, and can run before it, is also listed in
  `portable-hooks/crush.json`, so `sync-crush` installs it.
- A command takes plain words (`save`, `plan`), not dashed flags, and
  completes them: a `prompt.autocomplete` hook in `hooks/register.ts` suggests
  each one with a short description, with a test for it. Copy the pattern from
  `plugins/memory/` or `plugins/planner/`.

## Dev

Run this once per clone. The plugins share one Prettier, lint-staged and
TypeScript install at the root, and git then runs `./check --staged` (Prettier,
type checks and the tests of everything with staged changes) before each commit:

```
pnpm install
git config core.hooksPath .githooks
```

`./check` runs every suite; `./check --staged` only the staged ones.
