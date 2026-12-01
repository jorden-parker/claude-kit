# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: the maintainer, a developer who runs Claude Code every day and opens these pages from a terminal command between agent turns.

Secondary: developers who install a plugin from the marketplace and meet a page with no prior context. Each page must still make sense to them.

## Product Purpose

claude-kit is a Claude Code plugin marketplace. Its local browser pages do four jobs the terminal cannot:

- Review before acting: read and approve agent output (draft pull requests, mockups, plans) before anything is posted or applied.
- Watch live runs: see what agents are doing now, such as a design studio run.
- Track cost and checks: token cost per session, verification results and check-ins.
- Browse saved work: find and read notes, handoffs and plans saved on disk.

## Operating Context

Each page opens from a terminal command or a plugin slash command and is served on `127.0.0.1`.

- Notes viewer: `notes-viewer/`, started with `claude-kit notes`.
- Design studio monitor: `design-studio/monitor.html`, opened by a studio run.
- Ledger, daily and verify pages: `plugins/harness/hooks/`, started with `claude-kit ledger`.
- Draft pull request and review pages: `plugins/draft-pr/`.
- Design, audit and gallery pages: `plugins/ui-design/`.

## Capabilities and Constraints

Confirmed:

- Zero tokens to view. Pages render from files on disk and never call a model.

Seen in the code, asked about, and not confirmed as binding:

- Pages are local and single-file, with no build step.
- Pages share the tokens in `theme/kit-theme.css`.
- Pages are laid out to scan in seconds.

Undecided:

- Positioning: what these pages do that a neighbouring tool could not truthfully claim.

## Evidence on Hand

The pages listed under Operating Context exist and run. There are no testimonials, customers, benchmarks or press; future work must not invent any.

## Product Principles

1. The maintainer's daily workflow decides, and a stranger must still be able to read the page cold.
2. Nothing is posted or applied until a person approves it on the page.
3. Viewing a page costs no tokens.
4. Each page does one of the four jobs: review, watch, track or browse.
