# root-cause

Provides `/root-cause`: show Claude an error, and it finds and proves the root cause before anything changes. A small cause is fixed in the session by agents. A larger one is saved as a small plan.

The reply is a finished diagnosis. Claude runs every check that can run on your machine itself, and never asks you to run a command or confirm a guess.

## Usage

| Command                    | What it does                                                         |
| -------------------------- | -------------------------------------------------------------------- |
| `/root-cause <error>`      | Finds the cause, then fixes it or plans the fix, whichever fits      |
| `/root-cause fix <error>`  | Finds the cause and fixes it in the session, whatever the size       |
| `/root-cause plan <error>` | Finds the cause and saves the fix as small plans; no file is changed |
| `/root-cause`              | Diagnoses the latest failure in the conversation                     |

The error is whatever shows it: a screenshot attached to the message, a pasted message or stack trace, a log, or a command that fails. Typing `/root-cause ` suggests `fix` and `plan`.

Plain words work too: paste an error or attach a screenshot and ask "why does this happen?". Claude starts the `find-root-cause` skill when a message shows an error and asks for its cause. The skill has its own name because a skill named like the command would take `/root-cause` for itself, and it is hidden from the menu.

## What happens

1. **The session writes the error down.** It copies the message, the stack frames in project code and the trigger into text. An agent never sees an image, so a screenshot is read here.
2. **A `root-cause:investigator` agent investigates.** It runs on Sonnet with `Read`, `Grep`, `Glob` and `Bash`, for up to 60 turns, and edits no project file. It reproduces the error, follows the fault back from the line that reports it to the first line that is wrong, and proves the cause with an experiment that would fail if it were wrong. With no trigger named, it finds one.
3. **The session closes every gap.** It reads the lines the agent cites. A guess, a check left for someone else, an error that was not reproduced though it can be, or an `UNKNOWN` is a gap: the session runs the check itself or sends the agent back, for up to three rounds, then finishes the investigation itself. It stops short of a proven cause only for something your machine cannot give, such as a credential or a remote system.
4. **The session fixes or plans**, without asking which.

| Route | When                                                                                               | What runs                                                                                                                                                                     |
| ----- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix   | The cause is proven, the fix is one change in at most 3 files, and a check or a new test proves it | The session makes a change of a few lines itself; `harness:worker` makes a larger one and `harness:reviewer` reviews it once. The session then runs the trigger and the check |
| Plan  | Anything larger, or a choice only you can make                                                     | `write_small_plan` saves each change as a `fix` plan; `/small-plans build` builds them                                                                                        |

The session never commits or pushes a fix.

## What you get back

- `Cause:` what is wrong and why, with its `path:line`
- `How it fails:` the chain from the trigger to the message
- `Evidence:` the commands that were run and what each showed
- `Ruled out:` the other explanations that were tested
- `Done:` the files changed and the check's result, or the saved plans
- `Needs you:` only what your machine cannot settle

## What the agent may run

Tests, builds, the app on your machine, local requests, and the project's own install command when nothing runs without it. Scratch files go under `$TMPDIR`. It edits no project file, changes no git state, and runs nothing that acts outside the machine: no deploy, push or shared-database migration.

## What it needs

- **harness** runs the fix: its `worker` and `reviewer` agents, and its list of agents allowed to start, which names `root-cause:investigator` from harness 0.1.7 on. Without harness the session makes the change itself.
- **planner** saves the plans. Without it the plans are written in the reply and nothing is saved.
- On a host with no subagents, such as pi or Crush, the session investigates by the agent's rules.

`claude-kit agent-models` lists `root-cause:investigator`, to run it on another model.

## Install

`claude-kit update` installs it for your user, once, on a machine that has harness, and replaces the `diagnose` plugin it was first released as. Or by hand:

```
claude plugin marketplace add jorden-parker/claude-kit
claude plugin install root-cause@claude-kit --scope user
```

## Develop

```
pnpm test        # claude plugin test .
pnpm typecheck   # once Claude Code has laid .claude-plugin/types/
```
