---
name: find-root-cause
description: Find and prove the root cause of an error shown in a screenshot, a pasted message, a stack trace, a log or a failing command, then fix it or save the fix as a small plan. Use when the user shows an error and asks why it happens, what broke or how to fix it, and this conversation has not found the cause yet.
user-invocable: false
argument-hint: "[fix | plan] <the error, or attach a screenshot of it>"
---

# Find the root cause

You diagnose the error in full, then fix it or plan the fix, and only then answer. The error is in the request, in an attached screenshot, in pasted text, or in the conversation that led here.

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

Start the `root-cause:investigator` agent with `run_in_background` set to false. Its prompt holds what you wrote in step 1, the working directory, and the paths the error names. Wait for its answer, and run no command while it works.

Its answer starts with `CAUSE` or `UNKNOWN`, then `Chain:`, `Evidence:`, `Ruled out:`, `Fix:`, `Check:` and `Blocked:` lines.

When that agent cannot start, because the host has no subagents or the call is denied, do its work yourself: reproduce the error, find where the message comes from, follow the fault back to the first line that is wrong, and prove it with an experiment.

## 3. Close every gap

Read the lines the `Chain:` cites, and confirm that the code does what the answer says and that it explains the exact message.

The diagnosis has a gap when any of these is true:

- The answer is `UNKNOWN`, or the cited code does not match it.
- The `Evidence:` holds no command that was run, or the error was not reproduced though it can be on this machine.
- A sentence guesses, or leaves a check for someone else to run.
- A `Blocked:` line names something this machine can do, or a command that was refused approval. Run that command yourself, where the user can approve it.

Close each gap before you go on. Run the check yourself when it is one or two commands. Otherwise start the agent again with its answer and the gaps to close. After three rounds with the agent, finish the investigation yourself.

Stop short of a proven cause only when what is missing is something only the user has. Then the reply holds everything proven so far and names exactly what is needed and why.

## 4. Choose fix or plan

Fix now when all of these are true:

- The cause is proven.
- The fix is one change in at most 3 files.
- A check fails now and passes after the fix: the `Check:` command, a project test, or a test the fix adds first.
- No choice is left that only the user can make.

Otherwise plan. A `fix` or `plan` first word overrides this choice. Never fix or plan a cause that is not proven.

## 5. Fix

1. Make the change yourself when it is a few lines in one file: add the failing test first when the project has tests, then the fix. For anything larger, start the `harness:worker` agent with the goal, the files, the exact change as `path:line` and what it becomes, the callers the fix affects, the test to add first, and the check to run. When that agent cannot start, make the change yourself.
2. Run the trigger from step 1 and the check yourself, and confirm the error is gone. When the error is still there, the cause was wrong: go back to step 2 with what you learned.
3. For a change larger than a few lines, start the `harness:reviewer` agent once with the diff and the cause, and fix what it finds yourself. Skip the review when that agent cannot start.

Never commit or push.

## 6. Plan

Load `mcp__planner__write_small_plan` first: its description states the shape of a plan body, and the tool refuses a body that breaks it. Save one plan for each change, with kind `fix`. A fix that needs more than 6 steps becomes several plans, numbered so that each depends on earlier ones only.

- `## Goal`: the error no longer happens when the trigger runs.
- `## Context`: the message, the chain from trigger to message with each `path:line`, and the evidence. The implementer sees this plan only, never this conversation or the screenshot.
- `## Steps`: one edit per step, each with its file and place.
- `## Check`: the command that reproduces the error, in backticks, and the output to expect once it is fixed.
- `## Review`: the facts a reviewer confirms by reading the diff.

Name the set after the fault in 2 to 5 lowercase words joined by hyphens, such as `null-user-on-logout`. File it under the working directory's repository when that is the only project that fits; otherwise follow the tool's rules for `project`.

When that tool is missing, write the plans in your reply under the same five headings and save nothing.

## Reply

No preamble. The reply is complete: the user does nothing further to know what broke.

1. `Cause:` what is wrong and why, with the `path:line`.
2. `How it fails:` the chain from the trigger to the message, one line per step.
3. `Evidence:` the commands that were run and what each showed.
4. `Ruled out:` the other explanations that were tested. Leave this line out when there were none.
5. `Done:` the files changed, the check's result line and that nothing is committed, or each saved plan's order and title followed by `/small-plans build`.
6. `Needs you:` only a credential, a remote system or a choice that this machine cannot settle. Leave this line out when there is none.

End there. Add no next step that asks the user to run a command.
