import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installPlugin, startPlugin, TARGET_NAMES } from "./testing";

const PLANNER_TOOL_NAMES = [
  "write_small_plan",
  "set_small_plan_status",
  "start_small_plan",
  "finish_small_plan",
  "check_small_plan",
  "list_small_plans",
  "rename_small_plan_set",
  "update_small_plan",
  "run_small-plans",
];

const makeHookHome = () => mkdtemp(join(tmpdir(), "install-test-home-"));

for (const target of TARGET_NAMES) {
  test(`${target}: a plugin with tools is installed with its tools and run tools`, async () => {
    const plugin = await startPlugin(target, "planner");
    try {
      expect((await plugin.listToolNames()).sort()).toEqual(
        [...PLANNER_TOOL_NAMES].sort()
      );
      expect(await plugin.callTool("list_small_plans", {}))
        .toMatchObject({ isError: false });
      expect(existsSync(join(plugin.installedFolder, "plugin-host-entry.ts")))
        .toBe(false);
      expect(existsSync(join(plugin.installedFolder, "portable-commands")))
        .toBe(false);
    } finally {
      await plugin.stop();
    }
  });

  test(`${target}: a plugin whose commands are all hand-written prompts gets no bundle`, async () => {
    const { installedFolder } = await installPlugin(target, "prompt-optimizer");
    expect(
      ["plugin-host-server.mjs", "plugin-host-extension.js", ".mcp.json"].filter(
        (fileName) => existsSync(join(installedFolder, fileName))
      )
    ).toEqual([]);
  });
}

test("qwen: the MCP server is declared in .mcp.json and commands call the run tool with {{args}}", async () => {
  const { installedFolder } = await installPlugin("qwen", "planner");
  expect(
    JSON.parse(await readFile(join(installedFolder, ".mcp.json"), "utf8"))
  ).toEqual({
    mcpServers: {
      planner: {
        command: "node",
        args: ["${CLAUDE_PLUGIN_ROOT}/plugin-host-server.mjs"],
      },
    },
  });
  const commandText = await readFile(
    join(installedFolder, "commands", "small-plans.md"),
    "utf8"
  );
  expect(commandText).toContain("`mcp__planner__run_small-plans`");
  expect(commandText).toContain("<arguments>\n{{args}}\n</arguments>");
  expect(existsSync(join(installedFolder, "hooks", "hooks.json"))).toBe(false);
});

test("pi: a plugin whose commands run in the extension lists no prompts, and keeps the prompt file for the commands that need the model", async () => {
  const { installedFolder } = await installPlugin("pi", "planner");
  expect(
    JSON.parse(await readFile(join(installedFolder, "package.json"), "utf8"))
  ).toEqual({
    name: "claude-kit-planner",
    version: expect.any(String),
    keywords: ["pi-package"],
    pi: {
      extensions: ["./plugin-host-extension.js"],
    },
  });
  const promptText = await readFile(
    join(installedFolder, "prompts", "small-plans.md"),
    "utf8"
  );
  expect(promptText).toContain("`mcp__planner__run_small-plans`");
  expect(promptText).toContain("<arguments>\n$ARGUMENTS\n</arguments>");
});

test("pi: a hand-written portable command becomes a prompt with pi's placeholder", async () => {
  const { installedFolder } = await installPlugin("pi", "prompt-optimizer");
  const promptText = await readFile(
    join(installedFolder, "prompts", "optimize.md"),
    "utf8"
  );
  expect(promptText).toContain("<draft>\n$ARGUMENTS\n</draft>");
  expect(
    JSON.parse(await readFile(join(installedFolder, "package.json"), "utf8")).pi
  ).toEqual({ prompts: ["./prompts"] });
});

const readOpenCodeConfig = async (targetHome: string) =>
  JSON.parse(await readFile(join(targetHome, "opencode.json"), "utf8"));

test("opencode: the MCP server is declared under mcp.servers in opencode.json", async () => {
  const { targetHome, installedFolder } = await installPlugin("opencode", "planner");
  expect((await readOpenCodeConfig(targetHome)).mcp.servers.planner).toEqual({
    type: "local",
    command: ["node", join(installedFolder, "plugin-host-server.mjs")],
  });
});

test("opencode 1.x: the MCP server is declared directly under mcp", async () => {
  const { targetHome, installedFolder } = await installPlugin("opencode", "planner", {
    fakeCommands: { opencode: `[ "$1" = "--version" ] && echo 1.18.35; exit 0` },
  });
  expect((await readOpenCodeConfig(targetHome)).mcp.planner).toEqual({
    type: "local",
    command: ["node", join(installedFolder, "plugin-host-server.mjs")],
    enabled: true,
  });
});

test("opencode: commands land in the config's commands folder and call tools by OpenCode's names", async () => {
  const { targetHome } = await installPlugin("opencode", "planner");
  const commandText = await readFile(
    join(targetHome, "commands", "small-plans.md"),
    "utf8"
  );
  expect(commandText).toContain("`planner_run_small-plans`");
  expect(commandText).not.toContain("mcp__");
  expect(commandText).toContain("<arguments>\n$ARGUMENTS\n</arguments>");
});

test("opencode: skills are copied whole and name tools by OpenCode's names", async () => {
  const { targetHome } = await installPlugin("opencode", "draft-pr");
  const skillText = await readFile(
    join(targetHome, "skills", "draft-pr", "SKILL.md"),
    "utf8"
  );
  expect(skillText).not.toContain("mcp__draft-pr__");
});

test("opencode: agents become subagents without Claude-only model names and keep their tool limits", async () => {
  const { targetHome } = await installPlugin("opencode", "planner");
  const agentText = await readFile(
    join(targetHome, "agents", "small-plan-reviewer.md"),
    "utf8"
  );
  const frontmatter = agentText.split("---")[1]!;
  expect(frontmatter).toContain("mode: subagent");
  expect(frontmatter).toContain("description: ");
  expect(frontmatter).not.toMatch(/^(name|model|tools):/m);
  expect(frontmatter).toContain("permission:\n  edit: deny\n");
});

test("opencode: an output style is listed under instructions without its frontmatter", async () => {
  const { targetHome, installedFolder, environment } = await installPlugin(
    "opencode",
    "harness"
  );
  const stylePath = join(installedFolder, "output-styles", "adhd.md");
  expect((await readOpenCodeConfig(targetHome)).instructions).toEqual([stylePath]);
  expect(await readFile(stylePath, "utf8")).not.toStartWith("---");

  await Bun.spawn([join(import.meta.dirname, "..", "sync-opencode"), "harness"], {
    env: environment,
    stdout: "ignore",
  }).exited;
  expect((await readOpenCodeConfig(targetHome)).instructions).toEqual([stylePath]);
});

test("opencode: command hooks are installed as a plugin file that runs them", async () => {
  const { targetHome, workingDirectory } = await installPlugin("opencode", "harness");
  const { default: hookPlugin } = await import(
    join(targetHome, "plugins", "claude-kit-harness-hooks.js")
  );
  const toolHooks: Record<string, (event: unknown) => Promise<void>> = {};
  await hookPlugin.setup({
    tool: {
      hook: async (hookName: string, runHook: (event: unknown) => Promise<void>) => {
        toolHooks[hookName] = runHook;
      },
    },
    session: {
      hook: async () => {},
      get: async () => ({ location: { directory: workingDirectory } }),
      context: async () => [],
      synthetic: async () => {},
    },
  });

  expect(hookPlugin.id).toBe("claude-kit-harness-hooks");
  const previousHome = process.env.HOME;
  process.env.HOME = await makeHookHome();
  try {
    await expect(
      toolHooks["execute.before"]!({
        tool: "shell",
        sessionID: "ses_main",
        id: "call_1",
        input: { command: "git log" },
      })
    ).rejects.toThrow("git log");
  } finally {
    process.env.HOME = previousHome;
  }
});

test("opencode 1.x: no hook plugin file is installed, since it loads another plugin shape", async () => {
  const { targetHome } = await installPlugin("opencode", "harness", {
    fakeCommands: { opencode: `[ "$1" = "--version" ] && echo 1.18.35; exit 0` },
  });
  expect(existsSync(join(targetHome, "plugins"))).toBe(false);
  expect(existsSync(join(targetHome, "agents", "context-scout.md"))).toBe(true);
});

const readCrushFile = (targetHome: string, ...pathParts: string[]) =>
  readFile(join(targetHome, ...pathParts), "utf8");

const runCrushHook = async (
  installedFolder: string,
  workingDirectory: string,
  toolCall: Record<string, unknown>
) => {
  const hookProcess = Bun.spawn(["node", join(installedFolder, "crush-hooks.mjs")], {
    cwd: workingDirectory,
    env: { ...process.env, HOME: await makeHookHome() },
    stdin: new Blob([
      JSON.stringify({
        event: "PreToolUse",
        session_id: crypto.randomUUID(),
        cwd: workingDirectory,
        ...toolCall,
      }),
    ]),
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    exitCode: await hookProcess.exited,
    stdout: await new Response(hookProcess.stdout).text(),
    stderr: await new Response(hookProcess.stderr).text(),
  };
};

test("crush: the MCP server is declared in a crushrc fragment that the user's crushrc sources", async () => {
  const { targetHome, installedFolder } = await installPlugin("crush", "planner");
  const fragmentPath = join(targetHome, "claude-kit", "planner.crushrc");
  const generatedPath = join(targetHome, "claude-kit", "crushrc");
  expect(await readFile(fragmentPath, "utf8")).toBe(
    `mcp add planner --command node --args '${join(installedFolder, "plugin-host-server.mjs")}'\n`
  );
  expect(await readFile(generatedPath, "utf8")).toBe(`source '${fragmentPath}'\n`);
  expect(await readCrushFile(targetHome, "crushrc")).toBe(
    `if [ -f '${generatedPath}' ]; then source '${generatedPath}'; fi\n`
  );
});

test("crush: commands and skills are copied and call tools by Crush's names, and agents are left out", async () => {
  const { targetHome } = await installPlugin("crush", "planner");
  const commandText = await readCrushFile(targetHome, "commands", "small-plans.md");
  expect(commandText).toContain("`mcp_planner_run_small-plans`");
  expect(commandText).not.toContain("mcp__");
  expect(commandText).toContain("<arguments>\n$ARGUMENTS\n</arguments>");
  expect(existsSync(join(targetHome, "agents"))).toBe(false);

  const draftPr = await installPlugin("crush", "draft-pr");
  expect(
    await readCrushFile(draftPr.targetHome, "skills", "draft-pr", "SKILL.md")
  ).not.toContain("mcp__draft-pr__");
});

test("crush: the hooks of portable-hooks/crush.json run before the tools they match", async () => {
  const { targetHome, installedFolder, workingDirectory } = await installPlugin(
    "crush",
    "harness"
  );
  expect(await readCrushFile(targetHome, "claude-kit", "harness.crushrc")).toContain(
    `mcp add harness --command node --args '${join(installedFolder, "plugin-host-server.mjs")}'\nhook add PreToolUse --matcher '^(bash|view)$' --command 'node "${join(installedFolder, "crush-hooks.mjs")}"' --name claude-kit-harness --timeout 605\n`
  );

  const denied = await runCrushHook(installedFolder, workingDirectory, {
    tool_name: "bash",
    tool_input: { command: "git log" },
  });
  expect(denied.exitCode).toBe(2);
  expect(denied.stderr).toContain("git log");

  const allowed = await runCrushHook(installedFolder, workingDirectory, {
    tool_name: "bash",
    tool_input: { command: "git status --short" },
  });
  expect(allowed).toEqual({ exitCode: 0, stdout: "", stderr: "" });
});

test("crush: a hook's advice reaches the model as context, and multiedit counts as an edit", async () => {
  const { installedFolder, workingDirectory } = await installPlugin("crush", "verify");
  await Bun.write(join(workingDirectory, "package.json"), '{"scripts":{"test":"true"}}');
  await Bun.write(join(workingDirectory, "source.ts"), "export const one = 1;\n");

  const advised = await runCrushHook(installedFolder, workingDirectory, {
    tool_name: "multiedit",
    tool_input: {
      file_path: join(workingDirectory, "source.ts"),
      edits: [{ old_string: "1", new_string: "2" }],
    },
  });

  expect(advised.exitCode).toBe(0);
  expect(JSON.parse(advised.stdout).context.join("\n")).toContain("TDD reminder");
});

test("crush: rules and output styles are added as context files without frontmatter", async () => {
  const rulesPlugin = await installPlugin("crush", "verify");
  expect(
    await readCrushFile(rulesPlugin.targetHome, "claude-kit", "verify.crushrc")
  ).toContain(
    `option context-path '${join(rulesPlugin.installedFolder, "context", "tdd.md")}'\n`
  );

  const stylePlugin = await installPlugin("crush", "harness");
  expect(
    await readCrushFile(stylePlugin.targetHome, "claude-kit", "harness.crushrc")
  ).toContain(
    `option context-path '${join(stylePlugin.installedFolder, "output-styles", "adhd.md")}'\n`
  );
  expect(
    await readFile(join(stylePlugin.installedFolder, "output-styles", "adhd.md"), "utf8")
  ).not.toStartWith("---");
});

test("crush: syncing again keeps one source line and the user's own crushrc lines", async () => {
  const { targetHome, environment } = await installPlugin("crush", "planner");
  const userConfigPath = join(targetHome, "crushrc");
  await Bun.write(
    userConfigPath,
    `option metrics false\n${await readFile(userConfigPath, "utf8")}`
  );

  await Bun.spawn([join(import.meta.dirname, "..", "sync-crush"), "memory"], {
    env: environment,
    stdout: "ignore",
  }).exited;

  const generatedPath = join(targetHome, "claude-kit", "crushrc");
  expect(await readFile(userConfigPath, "utf8")).toBe(
    `option metrics false\nif [ -f '${generatedPath}' ]; then source '${generatedPath}'; fi\n`
  );
  expect(await readCrushFile(targetHome, "claude-kit", "crushrc")).toBe(
    ["memory", "planner"]
      .map((pluginName) => `source '${join(targetHome, "claude-kit", `${pluginName}.crushrc`)}'\n`)
      .join("")
  );
});
