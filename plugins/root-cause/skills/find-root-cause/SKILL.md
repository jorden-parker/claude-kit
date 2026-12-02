---
name: find-root-cause
description: Find and prove the root cause of an error shown in a screenshot, a pasted message, a stack trace, a log or a failing command, then fix it or save the fix as a small plan. Use when the user shows an error and asks why it happens, what broke or how to fix it, and this conversation has not found the cause yet.
user-invocable: false
argument-hint: "[fix | plan] <the error, or attach a screenshot of it>"
---

# Find the root cause

You diagnose the error in full, then fix it or plan the fix, and only then answer. The error is in the request, in an attached screenshot, in pasted text, or in the conversation that led here.

## The method

The diagnosis follows Matt Pocock's `diagnosing-bugs` method, in `diagnosing-bugs.md` in this skill folder. The agent works its Phases 1 to 4: a feedback loop that goes red on this bug, a minimal repro, ranked hypotheses, and instrumentation. You work Phases 5 and 6: the regression test, the fix and the cleanup. Read the file yourself before you investigate or fix anything yourself.

Where the method says to show the user something and wait, or to ask the user, the section below comes first.

## Finish before you answer

The user reads one reply, and it holds a finished diagnosis.

- Never ask the user to run a command, read a log or confirm a guess. What can be checked on this machine, you or an agent check before you answer.
- Never answer with a cause that is "likely" or "probable". Test it until it is proven or ruled out.
- Ask the user only for what this machine cannot give: a credential, access to a remote system, or a choice between two behaviors that are both reasonable.
- Go from the diagnosis straight to the fix or the plan. Do not stop to ask which one, or whether to go on.

## Pick the route

- The first word is `fix`: fix the cause in this session, whatever the size of the change.
- The first word is `plan`: save the fix as small plans and change no project file.
- Any other first word: you choose between the two in step 4.

`fix` and `plan` are routes only as the first word. The rest of the words are the error. With no words and no screenshot, the error is the latest failure in this conversation.

## 1. Write the error down

An agent gets text only and never sees an image, so put the error into words before you delegate. A token such as `[Image #1]` in the request names a screenshot attached to it.

- The message, word for word, with its error code or class.
- The stack trace frames that are in project code, each as `path:line`.
- The command or action that triggers it, when it is shown or said.
- What the user expected instead, when they said so.

From a screenshot, copy the text exactly as it reads. Write `[unreadable]` for a part you cannot read; never guess it. When the screenshot shows a wrong screen and no error text, describe what is wrong and where on the screen. When the request names a screenshot and no image is in this conversation, ask the user to send it again.

Start without asking when there is a message to search for or a failure to reproduce. A missing trigger is the agent's to find.

## 2. Investigate

Start the `root-cause:investigator` agent with `run_in_background` set to false. Its prompt holds what you wrote in step 1, the working directory, the paths the error names, and the absolute path of `diagnosing-bugs.md` as its method file. Wait for its answer, and run no command while it works.

Its answer starts with `CAUSE` or `UNKNOWN`, then `Loop:`, `Minimal repro:`, `Chain:`, `Hypotheses:`, `Fix:`, `Cleanup:` and `Blocked:` lines.

When that agent cannot start, because the host has no subagents or the call is denied, work Phases 1 to 4 of the method yourself.

## 3. Close every gap

Read the lines the `Chain:` cites, and confirm that the code does what the answer says and that it explains the exact message.

The diagnosis has a gap when any of these is true:

- The answer is `UNKNOWN`, or the cited code does not match it.
- The `Loop:` names no command that was run and went red on this bug, though one can be built on this machine.
- Fewer than three hypotheses were ranked, or one was left untested.
- A tagged debug log is still in the project: `git grep -n 'DEBUG-'` finds it.
- A sentence guesses, or leaves a check for someone else to run.
- A `Blocked:` line names something this machine can do, or a command that was refused approval. Run that command yourself, where the user can approve it.

Close each gap before you go on. Run the check yourself when it is one or two commands. Otherwise start the agent again with its answer and the gaps to close. After three rounds with the agent, finish the investigation yourself.

Stop short of a proven cause only when what is missing is something only the user has. Then the reply holds everything proven so far and names exactly what is needed and why.

## 4. Choose fix or plan

Fix now when all of these are true:

- The cause is proven.
- The fix is one change in at most 3 files.
- A check fails now and passes after the fix: the `Loop:` command, a project test, or a regression test the fix adds first.
- No choice is left that only the user can make.

Otherwise plan. A `fix` or `plan` first word overrides this choice. Never fix or plan a cause that is not proven.

## 5. Fix

This is Phase 5 and Phase 6 of the method.

1. Write the regression test first, at the seam the agent named: turn the minimal repro into a test and watch it fail. When no correct seam exists, write no test and say so in the reply.
2. Make the change yourself when it is a few lines in one file. For anything larger, start the `harness:worker` agent with the goal, the files, the exact change as `path:line` and what it becomes, the callers the fix affects, the regression test and the `Loop:` command. When that agent cannot start, make the change yourself.
3. Watch the regression test pass, then run the `Loop:` command and the trigger from step 1 on the original scenario, and confirm the error is gone. When it is still there, the cause was wrong: go back to step 2 with what you learned.
4. Clean up: `git grep -n 'DEBUG-'` finds no debug log, and every throwaway harness is deleted.
5. For a change larger than a few lines, start the `harness:reviewer` agent once with the diff and the cause, and fix what it finds yourself. Skip the review when that agent cannot start.

Never commit or push.

## 6. Plan

Load `mcp__planner__write_small_plan` first: its description states the shape of a plan body, and the tool refuses a body that breaks it. Save one plan for each change, with kind `fix`. A fix that needs more than 6 steps becomes several plans, numbered so that each depends on earlier ones only.

- `## Goal`: the error no longer happens when the trigger runs.
- `## Context`: the message, the minimal repro, the chain from trigger to message with each `path:line`, and the hypothesis that proved correct. The implementer sees this plan only, never this conversation or the screenshot.
- `## Steps`: the regression test first, where a correct seam exists, then one edit per step, each with its file and place.
- `## Check`: the `Loop:` command, in backticks, and the output to expect once it is fixed.
- `## Review`: the facts a reviewer confirms by reading the diff.

Name the set after the fault in 2 to 5 lowercase words joined by hyphens, such as `null-user-on-logout`. File it under the working directory's repository when that is the only project that fits; otherwise follow the tool's rules for `project`.

When that tool is missing, write the plans in your reply under the same five headings and save nothing.

## Reply

No preamble. The reply is complete: the user does nothing further to know what broke.

1. `Cause:` what is wrong and why, with the `path:line`.
2. `How it fails:` the chain from the trigger to the message, one line per step.
3. `Evidence:` the command that reproduces the error and the other commands that were run, with what each showed.
4. `Ruled out:` the other hypotheses that were tested, and what ruled each out.
5. `Done:` the files changed, the regression test added or why none fits, the check's result line and that nothing is committed, or each saved plan's order and title followed by `/small-plans build`.
6. `Needs you:` only a credential, a remote system or a choice that this machine cannot settle. Leave this line out when there is none.

End there. Add no next step that asks the user to run a command.
