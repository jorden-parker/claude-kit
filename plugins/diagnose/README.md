# diagnose

Provides `/diagnose`: show Claude an error, and it finds the root cause before anything changes. A small cause is fixed in the session by agents. A larger one is saved as a small plan.

## Usage

| Command                  | What it does                                                         |
| ------------------------ | -------------------------------------------------------------------- |
| `/diagnose <error>`      | Finds the cause, then fixes it or plans the fix, whichever fits      |
| `/diagnose fix <error>`  | Finds the cause and fixes it in the session, whatever the size       |
| `/diagnose plan <error>` | Finds the cause and saves the fix as small plans; no file is changed |

The error is whatever shows it: a screenshot attached to the message, a pasted message or stack trace, a log, or a command that fails. Typing `/diagnose ` suggests `fix` and `plan`.

Plain words work too: paste an error or attach a screenshot and ask "why does this happen?". `/diagnose` is a skill, so Claude starts it when a message shows an error and asks for its cause.

The menu lists it by its full name, `/diagnose:diagnose`.

## What happens

1. **The session writes the error down.** It copies the message, the stack frames in project code and the trigger into text. An agent never sees an image, so a screenshot is read here.
2. **A `diagnose:root-cause` agent investigates.** It runs on Sonnet with `Read`, `Grep`, `Glob` and `Bash`, and changes no project file. It reproduces the error where it can, then follows the fault back from the line that reports it to the first line that is wrong.
3. **The session confirms the cause.** It reads only the lines the agent cites. A cause that does not hold goes back to the agent once. After a second miss the session stops and says what is known and what would let the search go on. Nothing is fixed or planned from a cause it could not confirm.
4. **The session fixes or plans.**

| Route | When                                                                                                                             | What runs                                                                                                           |
| ----- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Fix   | The error was reproduced or the code plainly shows the fault, the fix is one change in at most 3 files, and a check can prove it | `harness:worker` makes the change, the session runs the trigger again, and `harness:reviewer` reviews the diff once |
| Plan  | Anything larger, a cause that was only inferred, or a choice only you can make                                                   | `write_small_plan` saves each change as a `fix` plan; `/small-plans build` builds them                              |

The session never commits or pushes a fix.

## What the agent reports

The `diagnose:root-cause` agent answers in a fixed form, 40 lines at most:

- `CAUSE` or `UNKNOWN`, and one sentence
- `Where:` the cause as `path:line`, then the place the error is reported
- `Evidence:` `reproduced`, with the command and its result, or `read from code`
- `Ruled out:` the other explanations and why each does not hold
- `Fix:` the smallest change that removes the cause
- `Check:` a command that fails now and passes once the fix is in
- `Open:` what it could not check, or a choice only you can make

## What it needs

- **harness** runs the fix: its `worker` and `reviewer` agents, and its list of agents allowed to start, which names `diagnose:root-cause` from harness 0.1.6 on. Without harness the session makes the change itself.
- **planner** saves the plans. Without it the plans are written in the reply and nothing is saved.
- On a host with no subagents, such as pi or Crush, the session investigates by the agent's rules.

`claude-kit agent-models` lists `diagnose:root-cause`, to run it on another model.

## Install

`claude-kit update` installs it for your user, once, on a machine that has harness. Or by hand:

```
claude plugin marketplace add jorden-parker/claude-kit
claude plugin install diagnose@claude-kit --scope user
```

## Develop

```
pnpm test        # claude plugin test .
pnpm typecheck   # once Claude Code has laid .claude-plugin/types/
```
