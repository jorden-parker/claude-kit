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

## The method

The diagnosis follows Matt Pocock's [`diagnosing-bugs`](https://github.com/mattpocock/skills/tree/main/skills/engineering/diagnosing-bugs) skill. Its text ships with this plugin as `skills/find-root-cause/diagnosing-bugs.md`, copied at commit `fe3b143` with only its frontmatter left out, beside its MIT license and its `scripts/hitl-loop.template.sh`. Nothing else needs installing. To take a newer version, copy the upstream `SKILL.md` over that file and keep the comment at its top.

| Phase                      | Who         | What it produces                                                                   |
| -------------------------- | ----------- | ---------------------------------------------------------------------------------- |
| 1. Build a feedback loop   | the agent   | One command that goes red on this bug, already run                                 |
| 2. Reproduce and minimise  | the agent   | The smallest scenario that still goes red                                          |
| 3. Hypothesise             | the agent   | 3 to 5 ranked hypotheses, each with the prediction it makes                        |
| 4. Instrument              | the agent   | Each hypothesis tested, with temporary logs tagged `[DEBUG-xxxx]` and then removed |
| 5. Fix and regression test | the session | The regression test written first and seen to fail, then the fix                   |
| 6. Cleanup                 | the session | The loop green on the original scenario, no debug log or throwaway harness left    |

Two places differ from the method, because the reply must be finished: the hypotheses are tested without waiting for you to look at the list, and a loop that needs a person at a screen is reported under `Needs you:` and never run for you.

## What happens

1. **The session writes the error down.** It copies the message, the stack frames in project code and the trigger into text. An agent never sees an image, so a screenshot is read here.
2. **A `root-cause:investigator` agent investigates.** It runs on Sonnet for up to 60 turns and works Phases 1 to 4. With no trigger named, it builds one. It leaves no change in the project: its only edits are the tagged logs, which it removes before it answers.
3. **The session closes every gap.** It reads the lines the agent cites. A guess, a check left for someone else, no command that went red, fewer than three hypotheses, a debug log left behind, or an `UNKNOWN` is a gap: the session runs the check itself or sends the agent back, for up to three rounds, then finishes the investigation itself. It stops short of a proven cause only for something your machine cannot give, such as a credential or a remote system.
4. **The session fixes or plans**, without asking which.

| Route | When                                                                                               | What runs                                                                                                                                    |
| ----- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix   | The cause is proven, the fix is one change in at most 3 files, and a check or a new test proves it | Phases 5 and 6. The session makes a change of a few lines itself; `harness:worker` makes a larger one and `harness:reviewer` reviews it once |
| Plan  | Anything larger, or a choice only you can make                                                     | `write_small_plan` saves each change as a `fix` plan, regression test first; `/small-plans build` builds them                                |

The session never commits or pushes a fix.

## What you get back

- `Cause:` what is wrong and why, with its `path:line`
- `How it fails:` the chain from the trigger to the message
- `Evidence:` the command that reproduces the error and the others that were run, with what each showed
- `Ruled out:` the other hypotheses that were tested, and what ruled each out
- `Done:` the files changed, the regression test and the check's result, or the saved plans
- `Needs you:` only what your machine cannot settle

## What the agent may run

Tests, builds, the app on your machine, local requests, and the project's own install command when nothing runs without it. Harnesses and scratch files go under `$TMPDIR`. Its only edits to project files are temporary tagged logs, removed before it answers. It changes no git state, and runs nothing that acts outside the machine: no deploy, push or shared-database migration.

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
