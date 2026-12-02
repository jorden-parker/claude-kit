---
name: tidy-notes-menu
description: Reformat the saved handoffs, project notes, small plans and brainstorms consistently without changing their content; a dry run unless you pass apply, and terms asks how names and abbreviations are written in titles
argument-hint: "[apply | terms]"
disable-model-invocation: true
---

Arguments: $ARGUMENTS

If the arguments are `apply`, call `mcp__memory__tidy_notes` with apply: true. Show the user its report as it is.

If the arguments are `terms`, call `mcp__memory__tidy_notes` with terms: true. It asks the user how each word that may be a name or an abbreviation is written, and whether each hyphenated word is a name that goes in backticks, and saves the answers. Show the user its report as it is.

Otherwise call `mcp__memory__tidy_notes` with no arguments, which is a dry run that writes nothing. Show the user its report as it is, and tell them `/tidy-notes-menu apply` writes the changes.
