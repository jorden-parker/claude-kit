import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { answer, groupAnswers } from "./checkins.ts";
import { entries, formPage, save, summary } from "./checkin-form.ts";

test("measured values map to the laptop buttons at the exact boundaries", () => {
  expect(answer(1, 79999).code).toBe("B2");
  expect(answer(1, 80000).code).toBe("B3");
  const group = {
    sessions: 8,
    medianContextTokens: 93412,
    medianToolResultCharacters: 17800,
    medianTokens: 500000,
    cacheReadPercent: 75,
    nudgedSessions: 2,
  };
  const page = formPage([], new URLSearchParams());
  for (const line of groupAnswers(group).split("\n")) {
    const label = line.split(" → ")[1];
    expect(page).toContain(label.replaceAll("<", "&lt;"));
  }
  expect(groupAnswers({ ...group, sessions: 0 })).toContain("B? · Unknown");
});

test("updating a follow-up preserves the baseline and compares only known bands", () => {
  const home = mkdtempSync(join(tmpdir(), "ledger-work-"));
  try {
    const form = new URLSearchParams({
      version: "v1",
      experiment: "work",
      phase: "Before",
      quality: "First try",
      B: "B3",
    });
    save(home, form);
    form.set("phase", "After");
    save(home, form);
    expect(summary(entries(home))).toContain("direction uncertain");
    form.set("B", "B2");
    save(home, form);
    expect(entries(home)).toHaveLength(2);
    expect(summary(entries(home))).toContain(
      "B2 · 40k–<80k (direction uncertain)"
    );
    expect(formPage(entries(home), form)).toContain('value="B2" checked');
    form.set("version", "v0");
    expect(() => save(home, form)).toThrow();
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("CLI analysis and verification read saved work answers without local sessions", () => {
  const home = mkdtempSync(join(tmpdir(), "ledger-cli-"));
  const cli = join(import.meta.dir, "../bin/claude-ledger");
  const run = (...args: string[]) =>
    Bun.spawnSync([cli, ...args], { env: { ...process.env, HOME: home } });
  try {
    const form = new URLSearchParams({
      version: "v1",
      experiment: "test workload",
      phase: "Before",
      quality: "First try",
      B: "B3",
    });
    save(home, form);
    form.set("phase", "After");
    form.set("A", "A2");
    form.set("B", "B2");
    save(home, form);
    for (const args of [
      ["analyze", "1"],
      ["verify", "all"],
      ["--verify", "2026-11-25"],
    ]) {
      const result = run(...args);
      expect(result.exitCode).toBe(0);
      expect(result.stdout.toString()).toContain(
        "B2 · 40k–<80k (direction uncertain)"
      );
      expect(result.stdout.toString()).toContain("too early");
    }
    run("--fixed", "older deployment");
    run("--fixed", "latest deployment");
    const compact = run("verify").stdout.toString();
    expect(compact).toContain("latest deployment");
    expect(compact).not.toContain("older deployment");
    expect(compact).toContain("After    A1  B?  C?  D?  E?  F?");
    expect(compact).toContain(
      "On your personal laptop, open claude-kit ledger → Record work results."
    );
    expect(compact.split("\n").length).toBeLessThan(9);
    expect(run("verify", "all").stdout.toString()).toContain(
      "older deployment"
    );
    expect(run("verify", "since", "2026-11-25").stdout.toString()).toContain(
      "Before   A1"
    );
    for (const args of [
      ["analyze", "0"],
      ["verify", "since", "2026-02-30"],
      ["verify", "since"],
    ]) {
      expect(run(...args).exitCode).toBe(2);
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("model context survives saving and mismatched models suppress directional claims", () => {
  const home = mkdtempSync(join(tmpdir(), "ledger-model-context-"));
  try {
    const form = new URLSearchParams({
      version: "v1",
      experiment: "same workload",
      phase: "Before",
      quality: "First try",
      main_model: "Sol",
      worker_models: "None recorded",
      effort: "medium",
      A: "A3",
      B: "B3",
    });
    save(home, form);
    form.set("phase", "After");
    form.set("B", "B2");
    save(home, form);
    expect(summary(entries(home))).toContain("lower, descriptive only");
    form.set("main_model", "Opus");
    save(home, form);
    const report = summary(entries(home));
    expect(report).toContain("Comparison unavailable");
    expect(report).not.toContain("lower, descriptive only");
    expect(report).toContain("Main model(s): Opus");
    expect(formPage(entries(home), form)).toContain('name="effort"');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
