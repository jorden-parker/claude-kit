# memory

Session memory and note management for Claude Code: `/handoff`, `/project-note`, `/project-notes`, and `/tidy-notes`. Everything stays on disk as plain Markdown files under `~/.local/share/`.

## Commands

| Command                                | What it does                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `/handoff [focus]`                     | Recap the session as background context and fill it into the composer                                  |
| `/handoff save [focus]`                | Save the recap without touching the composer                                                           |
| `/handoff list`                        | Show this project's saved handoffs, newest first                                                       |
| `/handoff resume [id] [extra context]` | Clear the session and load the latest handoff, or one by id, into the composer                         |
| `/project-note [topic]`                | Have Claude write a categorised project note (`fact`, `finding`, `decision`, `reference`, `debugging`) |
| `/project-notes organise`              | File existing `session-notes` entries as categorised project notes                                     |
| `/project-notes edit <change>`         | Have Claude update a saved note, handoff, small plan, or brainstorm                                    |
| `/project-notes audit`                 | Report (and fix) note folders filed under a worktree name instead of the repository name               |
| `/tidy-notes`                          | Dry-run Markdown formatting check across all four note stores (no LLM turn)                            |
| `/tidy-notes apply`                    | Reformat saved Markdown notes in place without changing their content (no LLM turn)                    |
| `/tidy-notes terms`                    | Ask how each title word that may be a name or an abbreviation is written, and save the answers         |

Typing `/handoff `, `/project-notes `, or `/tidy-notes ` suggests its subcommands.

## Handoffs (`/handoff`)

- Add `--topic <name>` anywhere in the arguments to file, list, or resume under a specific topic folder.
- Running `/handoff save` or `/handoff resume` with no extra arguments opens an interactive box above the prompt (or in a side pane in VS Code) for optional notes and handoff selection.
- By default, recaps are written directly via `haiku` in the background (falling back to the internal `memory:recap` Haiku subagent if the API refuses, then to the conversation), without an extra full-context question turn.
- When the recap comes back with an `## Open questions for the user` section, `/handoff` asks each question in the question dialog (the listed likely answers, or free text) before saving, and writes the answer as an `Answer:` line under it. This uses no model tokens. With no questions, nothing is asked; if the dialog is unavailable or dismissed, the recap is kept as written.
- The internal `memory:recap` agent is hidden from the model via `agent.offer` and sets `omitClaudeMd: true`.

### Settings (`/config`)

| Row                      | Default | What it does                                                                                                                                        |
| ------------------------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Recap writer             | `haiku` | Who writes the recap: `haiku` (background Haiku with subagent fallback), `subagent` (Haiku subagent directly), or `conversation` (normal turn).     |
| Ask open questions first | `false` | When enabled, the session's own model asks open questions in a short turn before the recap is written. Off by default to avoid a full-context turn. |

## Project notes (`/project-note`, `/project-notes`)

Categories: `fact`, `finding`, `decision`, `reference`, and `debugging`. Debugging notes must include the six sections (`## Why these steps`, `## Steps taken`, `## Evidence`, `## Findings`, `## Next steps`, `## Draft Shortcut ticket`). Saving a note places a compact `NOTE` card in the transcript.

- `/project-notes audit` runs the read-only scan directly first. When every folder is already in place, it prints the report immediately with no LLM turn; Claude is only invoked when misplaced or unresolved folders need action.
- `/project-notes edit <change>` edits existing saved notes with `Edit` (auto-allowed inside the four stores under `~/.local/share`, excluding `index.md`).

## Tidying notes (`/tidy-notes`)

- `/tidy-notes`, `/tidy-notes apply` and `/tidy-notes terms` run directly in the command hook without invoking an LLM turn.
- The deferred `tidy_notes` tool remains registered for natural-language and skill-menu invocations.
- Formats LF line endings, trailing whitespace, blank lines, heading spacing, bullet markers, front matter key ordering, and repeated handoff titles while verifying that content is preserved before writing.
- Puts each title in title case: the front matter `title` of a handoff, project note or small plan, and the first `#` heading of a brainstorm file. Only the case of letters changes. Small words inside the title are lowered (`Add the Viewer`), and abbreviations and product names take the casing in the terms list (`API`, `TUI`, `GitHub`, `macOS`).
- Puts known hyphenated names in backticks wherever they stand as a word, in titles and in the text: `claude-kit` becomes `` `claude-kit` ``. A name is known when it is a lowercase hyphenated project folder in one of the four stores, or a lowercase hyphenated line in the terms file. Front matter other than the title, code blocks, text already in backticks, links, paths, URLs, flags and file names are left alone, and so is a title that the backticks would push past 100 characters.
- Leaves code as written: text in backticks, file names, paths, flags, names with an inner capital or an underscore, and lowercase hyphenated names such as `claude-kit`.
- Reads your own terms from `~/.config/claude-kit/title-terms.txt` (override with `TITLE_TERMS_FILE`): one term per line, in the casing it should keep, with `#` starting a comment line. A term is a single word, so a line with a space is ignored. Your terms win over the built-in ones in `hooks/title-case.ts`. `claude-kit notes` reads the same file and keeps the same built-in list in `notes-viewer/title_case.go`, so change both lists together.
- `/tidy-notes terms` fills that file by asking. It looks for words that are probably names or abbreviations and asks about each in the question dialog, with the likely answers as options and free text under "Other". Each answer is added to the file, so a word is asked about once. Closing the dialog keeps the answers given so far, and a typed answer that is a different word skips that one.
- A title word is asked about when your notes point to it being a name: the notes mostly write it with capitals inside it (`MLX`, `FooBar`), they mostly use it as a short command in backticks (`` `cl logs` ``), it is a project folder's name, or it is two to five letters with no vowel (`cfg`). Words in the terms list and code are never asked about. A dry run and an apply list the words still waiting.
- A hyphenated word is asked about when the notes put it in backticks in some places and leave it bare in others (`` `bash-trim` `` and bash-trim). Answering that it is a name saves it in lowercase, so it gets backticks everywhere; answering that it is ordinary words saves it capitalized (`First-Token`), which is how titles then write it.

## Storage

All existing store paths are preserved for compatibility with `claude-kit notes` (`notes-viewer`):

- `~/.local/share/handoffs/<project>/<id>-<title>.md` (override with `HANDOFFS_DIR`)
- `~/.local/share/project-notes/<project>/<category>/<date>-<slug>.md` (override with `PROJECT_NOTES_DIR`)
- `~/.local/share/small-plans/<project>/...` (override with `SMALL_PLANS_DIR`)
- `~/.local/share/brainstorm/<project>/...` (override with `BRAINSTORM_DIR`)

Run `claude-kit notes` in a terminal to browse every saved note in the browser.

## Dev

```
pnpm run typecheck
pnpm run test
```
