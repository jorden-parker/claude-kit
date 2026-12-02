# verify

Unified coding guardrails consolidating `code-style`, `tdd`, and `quality-gates`.

- **Pre-edit checks (`PreToolUse` on `Edit|Write`):** Blocks newly introduced comments (`no-comments.sh`), short/vague identifiers (`naming-check.sh`), and untested new implementation files (`tdd-require-red.sh`) before mutating disk.
- **Shared verification cache (`PostToolUse` on `Bash`):** Records passing test runs and `fallow audit` runs into `verification-cache.sh` so `Stop` and `SubagentStop` gates skip redundant re-runs.
- **Bounded finish gates (`Stop` / `SubagentStop`):**
  - `naming-review-gate.sh` runs on main-session `Stop` only when a turn adds ≥ 30 source lines (`CODE_STYLE_NAMING_MIN_LINES`), and is omitted from `SubagentStop`. The `naming-review` skill it asks for reads the added lines only (`git diff HEAD -U0`) and writes down only the names that fail; its description no longer asks Claude to run it after every code change.
  - `tdd-green-gate.sh` detects the package runner from lockfiles (`bun`, `pnpm`, `yarn`, `npm`) and caps consecutive blocks at 2.
  - `lint-fallow-gate.sh` ignores read-only subagent delegations and caps consecutive blocks at 2.
  - `verify-before-finish-gate.sh` ensures code edits are verified before finishing.
- **Commit/push gate (`PreToolUse` on `Bash`):** `fallow-gate.sh` blocks commits and pushes that fail `fallow audit`.
