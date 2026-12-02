---
name: diagnose
description: Find the root cause of an error shown in a screenshot, a pasted message, a stack trace, a log or a failing command, then fix it or save the fix as a small plan. Use when the user shows an error and asks why it happens, what broke or how to fix it, and this conversation has not found the cause yet.
argument-hint: "[fix | plan] <the error, or attach a screenshot of it>"
---

# Diagnose an error

You find the cause before anything changes. The error is in the words after the command, in an attached screenshot, in pasted text, or in the request that led here.

## Pick the route

- The first word is `fix`: fix the cause in this session, whatever the size of the change.
- The first word is `plan`: save the fix as small plans and change no project file.
- Any other first word: you choose between the two in step 4.

`fix` and `plan` are routes only as the first word. The rest of the words are the error.

## 1. Write the error down

An agent gets text only and never sees an image, so put the error into words before you delegate:

- The message, word for word, with its error code or class.
- The stack trace frames that are in project code, each as `path:line`.
- The command or action that triggers it, when it is shown or said.
- What the user expected instead, when they said so.

From a screenshot, copy the text exactly as it reads. Write `[unreadable]` for a part you cannot read; never guess it. When the screenshot shows a wrong screen and no error text, describe what is wrong and where on the screen.

Ask nothing when you can start. Ask one question with AskUserQuestion only when there is no message to search for and nothing says what triggers the error.

## 2. Investigate

Start the `diagnose:root-cause` agent with `run_in_background` set to false. Its prompt holds what you wrote in step 1, the working directory, and the paths the error names. Wait for its answer, and run no command while it works.

Its answer starts with `CAUSE` or `UNKNOWN`, then `Where:`, `Evidence:`, `Ruled out:`, `Fix:`, `Check:` and `Open:` lines.

When that agent cannot start, because the host has no subagents or the call is denied, investigate yourself by its rules: reproduce the error first, find where the message comes from, and follow the fault back to the first line that is wrong.

## 3. Confirm the cause

Read the lines under `Where:`, and nothing more. Confirm two things: the code does what the answer says, and that explains the exact message.

- When either does not hold, start the agent once more with its answer and what does not fit.
- After a second miss, or an `UNKNOWN`, stop. Reply with what is known, what was ruled out, and the one thing that would let the search go on, such as a command that reproduces the error or a log.

Never fix or plan a cause you could not confirm.

## 4. Choose fix or plan

Fix now when all of these are true:

- The evidence is `reproduced`, or the cited lines plainly show the fault.
- The fix is one change in at most 3 files.
- A check exists that fails now and passes after the fix: the `Check:` command, or a project test.
- Nothing under `Open:` is a choice only the user can make, such as which of two behaviors is right.

Otherwise plan. A `fix` or `plan` first word overrides this choice.

## 5. Fix

1. Start the `harness:worker` agent with the goal, the files, the exact change as `path:line` and what it becomes, the test to add first when the project has tests, and the check to run. When that agent cannot start, make the change yourself.
2. When it answers `DONE`, run the trigger from step 1 once and confirm the error is gone. When the error is still there, the cause was wrong: go back to step 2 with what you learned.
3. Start the `harness:reviewer` agent once with the diff and the cause, and fix what it finds yourself. Skip the review when that agent cannot start.

Never commit or push.

## 6. Plan

Load `mcp__planner__write_small_plan` first: its description states the shape of a plan body, and the tool refuses a body that breaks it. Save one plan for each change, with kind `fix`. A fix that needs more than 6 steps becomes several plans, numbered so that each depends on earlier ones only.

- `## Goal`: the error no longer happens when the trigger runs.
- `## Context`: the message, the cause with its `path:line`, and the evidence. The implementer sees this plan only, never this conversation or the screenshot.
- `## Steps`: one edit per step, each with its file and place.
- `## Check`: the command that reproduces the error, in backticks, and the output to expect once it is fixed.
- `## Review`: the facts a reviewer confirms by reading the diff.

Name the set after the fault in 2 to 5 lowercase words joined by hyphens, such as `null-user-on-logout`. File it under the working directory's repository when that is the only project that fits; otherwise follow the tool's rules for `project`.

When that tool is missing, write the plans in your reply under the same five headings and save nothing.

## Reply

No preamble, 15 lines at most:

1. `Cause:` one or two sentences, with the `path:line`.
2. `Evidence:` reproduced, with the command, or read from the code.
3. `Done:` the files changed and the check's result line, or each saved plan's order and title followed by `/small-plans build`.
4. `Open:` what is not confirmed, and any choice left to the user. Leave this line out when nothing is open.
