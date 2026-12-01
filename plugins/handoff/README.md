# handoff

`/handoff [focus]` records the current session as background context for a later session (goal, what is done, what is still open, files and commands mentioned, open questions), then fills it into the composer so you can edit it or press Enter. It is a note to read, never a task or a plan. Every handoff is also saved as a Markdown file, filed in a folder Claude picks from what the work is about, so it can be loaded later.

## Usage

The first word picks the action. Anything else is the focus, which centers the recap on one topic. The only flag is `--topic <name>`, described under Topics.

| Command                                | What it does                                                                       |
| -------------------------------------- | ---------------------------------------------------------------------------------- |
| `/handoff [focus]`                     | Recap the session into the composer                                                |
| `/handoff save [focus]`                | Only save the recap                                                                |
| `/handoff list`                        | Show this project's handoffs, newest first                                         |
| `/handoff resume [id] [extra context]` | Put a saved handoff into the composer of a fresh session: the latest, or one by id |

Typing `/handoff ` suggests the actions.

## Topics

`--topic <name>` (one word, anywhere in the arguments) names the folder yourself. It files the handoff under that name, asks no folder question and adds a `topic: <name>` line after `cwd:` in the saved file. Use it with `list` and `resume` to reach a folder other than the session's own.

- `/handoff save --topic <name>`
- `/handoff list --topic <name>`
- `/handoff resume --topic <name> [id]`

- `/handoff the failing test` centers the recap on the failing test
- `/handoff save the auth change` leaves the composer alone and prints the handoff's id and file path
- `/handoff resume 3` runs `/clear`, then fills recap #3 into the composer of the fresh session. Nothing is sent until you press Enter, so you can read and edit it first. Words after the id are extra context: `/handoff resume 3 start with the failing test` fills `The user's request: start with the failing test` as the task, with recap #3 below it as background only, so the session does what you asked instead of carrying on with the recap's remaining work. Without an id the words go to the latest handoff. The saved file is not changed. If the composer cannot be filled, the recap is copied to the clipboard and shown instead
- `/handoff list` shows the ten newest: id, time (UTC) and the recap's first line

The old dashed forms (`--save`, `--list`, `--resume`) still work as the first word.

## Boxes

`/handoff save` and `/handoff resume` with nothing after them open a small box in the band above the prompt instead of running at once. The box takes the keyboard, so you can type straight away.

- **Notes box** (`save`): a three-line field for notes to the next session. Enter hands off; an empty field means no notes. The notes are guidance for whoever writes the recap, not text to include: a direction to take, or extra requests. The writer works out what they mean and writes that into the recap in its own words, so the notes do not appear word for word in the prompt or in the saved file. The recap is only written after you press Enter
- **Resume box** (`resume`): the same notes field, then a list of this project's ten newest handoffs. Enter in the field resumes the latest. Tab to the list, pick another with the arrows, and Enter resumes that one. The recap is already written, so the notes become the request, with the recap below it as background, in the composer where you can edit them
- Each box has a button for the same action and a Cancel button. Esc only hands the keys back to the prompt; Cancel closes the box. Either way nothing is written and the session is left alone
- Typing anything after the action skips the box: `/handoff save the parser`, `/handoff resume 3`, `/handoff resume start with the tests`
- VS Code draws no band, so there the box opens in a side pane. Where a box cannot be drawn (a headless run, Qwen Code, pi, OpenCode), `save` runs at once without notes, and `resume` asks which handoff in the host's own question prompt (pi's select dialog, an MCP elicitation). Dismissing that question resumes nothing; a host that cannot ask resumes the latest handoff

While a handoff runs, the band shows a small progress panel: a spinner, the current step (asking, writing, saving) and the steps done and still to come. It goes away when the handoff ends or is cancelled.

## Open questions

A handoff can hinge on decisions only you can make. Before the recap is written, `/handoff` has the session's own model judge that: in a short normal turn it asks you each such decision in Claude Code's own question dialog, then passes your answers to the recap writer. With `/handoff save` this comes after the notes box.

- The session's own model judges because it sees the whole session, where the recap writer gets the last 40 messages. Its turn stays short: it asks, then replies with one line per question
- An answer goes to the writer as a decision. The writer puts it into the recap in its own words, where it belongs (the goal, or as context or a constraint), so the handoff holds no question-and-answer lines
- A question you do not answer stays under `## Open questions for the user`
- Interrupting that turn cancels the handoff
- With Recap writer set to `conversation`, the session's own model asks and writes the recap in one turn
- A host without conversation turns (Qwen Code, pi, OpenCode) asks nothing: there the recap lists what is open

## Where handoffs live

Each handoff is one file:

```
~/.local/share/handoffs/<project>/<id>-<title>.md
```

- `<project>` is a folder named after what the work is about. It need not be a repository: it can be a new folder for the topic at hand. You never have to name it
- The recap writer is shown the folders that exist and names the ones that fit on a `Folder:` line, best first; the line is dropped from the recap. A folder that exists and fits usually wins; when none fits it gives a new name
- When its pick is the session's own folder, the handoff is saved there with no question. Otherwise /handoff asks "Where should this handoff be filed?" and offers its picks, new folders marked, with the session's own folder last. You can type another name. Dismiss the question and the first pick is used
- The session's own folder is the repository the session is in, not the folder. A linked worktree, or a worktree of a bare repository (`thing.git`, `thing/.bare`), files its handoffs with the repository it belongs to, so every worktree of one repository shares one list. This needs git 2.31 or newer; outside git, or with an older git, the project is the working directory's own name, except inside `<repo>/.claude/worktrees/<name>`, which files under `<repo>`. `/project-notes audit` moves handoffs an older version saved under a worktree's name
- Ids count up per folder. `list` and `resume` look at the session's own folder; add `--topic <name>` for another one. The reply to `/handoff save` gives the exact resume command
- The file starts with front matter (`title`, `project`, `created`, `cwd`, `focus`), then the recap without its title line. The title is the recap's first line, which the recap writer keeps to a short name of the work, and the file name is made from it. It is saved in the front matter only, so `claude-notes` shows it once; `list` and `resume` read it from there and put it back above the recap. Files saved by older versions hold the title in the body too: `/tidy-notes apply` (the `tidy-notes` plugin) removes the repeat. Below the title and `Folder:` lines, the recap writer is told to put each repository name, file name, path, command and other code or file reference in backticks. Edit or delete the files freely
- Set `HANDOFFS_DIR` to keep them somewhere else
- Handoffs that earlier versions kept in the plugin store are written out as files the first time `/handoff` runs. The `.claude/handoffs/` files that `--save` used to write inside a project are no longer written; the ones already there are left alone

## Viewer

Run `claude-notes` in a terminal to browse every saved note in the browser. See [Notes viewer](../../README.md#notes-viewer).

## How the recap is written

The recap uses the last 40 messages of the conversation. Nothing beyond the conversation is added. With no messages it says "Nothing to recap yet."

Every recap has the same shape, so it reads the same in the composer and in `claude-notes`:

```
<title, 60 characters at most>

<one or two sentences: what the work is and where it stands>

## Goal

## Done

## Still open

## Files and commands

## Open questions for the user
```

Goal is a sentence or two; the other sections are short bullets, one fact each. A section with nothing to say is left out.

When the composer cannot take the text (a headless run, or a dialog holding the keys), the recap is copied to the clipboard and printed instead. The recap is also handed to the model as hidden context, so a follow-up question about it refers to the recap.

The recap is written by a subagent on Haiku, which gets the last 40 messages. A subagent runs as part of the session, so it also works behind an API proxy that refuses background requests while subagents and normal turns get through.

With Recap writer set to `haiku`, Haiku is asked in the background first, which skips the subagent's start-up where the API allows it. A rate-limited, overloaded or failing API is retried after 1, 2 and 4 seconds. If Haiku still returns an API error, `/handoff` says so (`Haiku could not write the recap (API error 429, rate_limit). A subagent is writing the recap…`) and starts the subagent with the same last 40 messages.

Nothing is saved until the subagent ends, so wait for it before closing the session: the status line under the prompt says `A subagent is writing the recap…` until then. When the subagent ends, its answer is saved or filled as the command asked; a toast reports the result, and the status line keeps it (`Saved as handoff #3. …`) until the next prompt. The subagent's report is dropped before it reaches the conversation (`Prompt dropped by a hook: The handoff subagent finished; its result is in the status line.`), so the session's own model takes no turn and the recap stays out of the transcript.

If the subagent cannot start, or ends with no answer, the conversation writes the recap instead: `/handoff` submits the recap rules as a normal turn, the session's own model answers, and the result is printed beneath that answer.

A host that cannot start subagents at all (Qwen Code, pi, OpenCode) gets the recap from the model call instead. There the model call returns the reply the calling model wrote and passed to the command.

## Settings

The row appears in `/config` under the plugin.

| Row          | Default    | What it does                                                                                                                                                                                                                                                                                                                                                           |
| ------------ | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Recap writer | `subagent` | Who writes the recap: `subagent`, `haiku` or `conversation`. `subagent` starts a Haiku subagent at once. `haiku` asks Haiku in the background first and starts the subagent when the API refuses; it is quicker where background requests are allowed. `conversation` has the session's own model write the recap as a normal turn, which leaves it in the transcript. |

## Install

Installs at user scope, so it works in every directory. On any machine:

```
claude plugin marketplace add jorden-parker/claude-kit
claude plugin install handoff@claude-kit --scope user
```

On the dev machine, add the local checkout instead:

```
claude plugin marketplace add ~/src/claude-kit
claude plugin install handoff@claude-kit --scope user
```

The marketplace is defined in `.claude-plugin/marketplace.json` at the repo root.

## Edits

The plugin is read from this folder. After a change, run `/reload-plugins`. No reinstall is needed.

## Don't

Don't load this mod with `CLAUDE_CODE_PLUGIN_DIRS` or `--plugin-dir`. It then loads twice: once as `@inline` and once as `@claude-kit`.

## Uninstall

```
claude plugin uninstall handoff@claude-kit
```

## Dev

```
pnpm test        # claude plugin test . and go test in web/
pnpm typecheck
```
