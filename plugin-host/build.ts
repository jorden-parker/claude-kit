import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { describePlugin, type PluginDescription } from "./host-tools";
import { FRONTMATTER_PATTERN } from "./installed-files";
import { startHostedPlugin } from "./pi-extension";

type TargetName = "qwen" | "pi" | "opencode" | "crush" | "codex";

type Target = {
  bundleName: string;
  starterName: string;
  exportsStarter?: boolean;
  commandFolder: string;
  argumentsPlaceholder: string;
  commandsAreSkills?: boolean;
  hookBundle?: HookBundle;
  writeManifest: (staged: StagedPlugin) => void;
};

type HookBundle = {
  composeBundleName: (pluginName: string) => string;
  hooksPath: string;
  starterName: string;
  startStatement: string;
  isInstalledOutsidePlugin: boolean;
};

type StagedPlugin = {
  pluginName: string;
  pluginVersion: string;
  stagedFolder: string;
  hasBundle: boolean;
  hasHookBundle: boolean;
  target: Target;
};

type HooksFile = { modules?: string[]; hooks?: unknown };

const HOST_FOLDER = import.meta.dirname;
const PORTABLE_COMMAND_FOLDER = "portable-commands";
const PORTABLE_ARGUMENTS_PLACEHOLDER = "{{args}}";
const ENTRY_NAME = "plugin-host-entry.ts";
const CLAUDE_HOOKS_PATH = join("hooks", "hooks.json");
const PORTABLE_HOOK_FOLDER = "portable-hooks";
const PI_HOOK_BUNDLE_NAME = "pi-hooks-extension.js";
const PI_HOOK_BUNDLE: HookBundle = {
  composeBundleName: () => PI_HOOK_BUNDLE_NAME,
  hooksPath: CLAUDE_HOOKS_PATH,
  starterName: "createPiHookExtension",
  startStatement: "export default createPiHookExtension(hookHost);",
  isInstalledOutsidePlugin: false,
};
const OPENCODE_HOOK_BUNDLE: HookBundle = {
  composeBundleName: (pluginName) =>
    join("plugins", `claude-kit-${pluginName}-hooks.js`),
  hooksPath: CLAUDE_HOOKS_PATH,
  starterName: "createOpenCodeHookPlugin",
  startStatement: "export default createOpenCodeHookPlugin(hookHost);",
  isInstalledOutsidePlugin: true,
};
const CRUSH_HOOK_BUNDLE: HookBundle = {
  composeBundleName: () => "crush-hooks.mjs",
  hooksPath: join(PORTABLE_HOOK_FOLDER, "crush.json"),
  starterName: "runCrushHooks",
  startStatement: "await runCrushHooks(hookHost);",
  isInstalledOutsidePlugin: false,
};

const writeJson = (filePath: string, content: unknown) =>
  writeFileSync(filePath, `${JSON.stringify(content, null, 2)}\n`);

const readJson = (filePath: string) =>
  JSON.parse(readFileSync(filePath, "utf8"));

const hasCommandHooksFile = (folder: string) => {
  const hooksPath = join(folder, CLAUDE_HOOKS_PATH);
  return existsSync(hooksPath) && readJson(hooksPath).hooks !== undefined;
};

const splitFrontmatter = (text: string) => {
  const frontmatter = text.match(FRONTMATTER_PATTERN)?.[0] ?? "";
  const description = frontmatter.match(/^description:\s*(.*)$/m)?.[1]?.trim();
  return {
    description: description?.startsWith('"')
      ? (JSON.parse(description) as string)
      : description,
    body: text.slice(frontmatter.length),
  };
};

const writeSkill = (
  skillFolder: string,
  skillName: string,
  description: string,
  body: string
) => {
  mkdirSync(skillFolder, { recursive: true });
  writeFileSync(
    join(skillFolder, "SKILL.md"),
    [
      "---",
      `name: ${skillName}`,
      `description: ${JSON.stringify(description)}`,
      "---",
      "",
      body.trimEnd(),
      "",
    ].join("\n")
  );
};

const listExistingFolders = (stagedFolder: string, folderNames: string[]) =>
  folderNames.filter((folderName) =>
    existsSync(join(stagedFolder, folderName))
  );

const TARGETS: Record<TargetName, Target> = {
  qwen: {
    bundleName: "plugin-host-server.mjs",
    starterName: "serveQwenPlugin",
    commandFolder: "commands",
    argumentsPlaceholder: "{{args}}",
    writeManifest: ({ pluginName, stagedFolder, hasBundle, target }) => {
      if (!hasBundle) return;
      writeJson(join(stagedFolder, ".mcp.json"), {
        mcpServers: {
          [pluginName]: {
            command: "node",
            args: [`\${CLAUDE_PLUGIN_ROOT}/${target.bundleName}`],
          },
        },
      });
    },
  },
  pi: {
    bundleName: "plugin-host-extension.js",
    starterName: "createPiPluginExtension",
    exportsStarter: true,
    commandFolder: "prompts",
    argumentsPlaceholder: "$ARGUMENTS",
    hookBundle: PI_HOOK_BUNDLE,
    writeManifest: ({
      pluginName,
      pluginVersion,
      stagedFolder,
      hasBundle,
      hasHookBundle,
      target,
    }) => {
      const [skillFolder] = listExistingFolders(stagedFolder, ["skills"]);
      const [promptFolder] = listExistingFolders(stagedFolder, [
        target.commandFolder,
      ]);
      const extensionPaths = [
        ...(hasBundle ? [`./${target.bundleName}`] : []),
        ...(hasHookBundle ? [`./${PI_HOOK_BUNDLE_NAME}`] : []),
      ];
      writeJson(join(stagedFolder, "package.json"), {
        name: `claude-kit-${pluginName}`,
        version: pluginVersion,
        keywords: ["pi-package"],
        pi: {
          ...(extensionPaths.length > 0 ? { extensions: extensionPaths } : {}),
          ...(skillFolder ? { skills: [`./${skillFolder}`] } : {}),
          ...(promptFolder && !hasBundle
            ? { prompts: [`./${promptFolder}`] }
            : {}),
        },
      });
    },
  },
  opencode: {
    bundleName: "plugin-host-server.mjs",
    starterName: "serveOpenCodePlugin",
    commandFolder: "commands",
    argumentsPlaceholder: "$ARGUMENTS",
    hookBundle: OPENCODE_HOOK_BUNDLE,
    writeManifest: () => {},
  },
  codex: {
    bundleName: "plugin-host-server.mjs",
    starterName: "serveCodexPlugin",
    commandFolder: "skills",
    argumentsPlaceholder: "the user's supplied arguments",
    commandsAreSkills: true,
    writeManifest: ({ pluginName, pluginVersion, stagedFolder, hasBundle, target }) => {
      const { description } = readJson(
        join(stagedFolder, ".claude-plugin", "plugin.json")
      );
      const owner = readJson(
        join(HOST_FOLDER, "..", ".claude-plugin", "marketplace.json")
      ).owner;
      const hasSkills = existsSync(join(stagedFolder, "skills"));
      const hasCommandHooks = hasCommandHooksFile(stagedFolder);
      mkdirSync(join(stagedFolder, ".codex-plugin"), { recursive: true });
      writeJson(join(stagedFolder, ".codex-plugin", "plugin.json"), {
        name: pluginName,
        version: pluginVersion,
        description,
        ...(owner ? { author: owner } : {}),
        ...(hasSkills ? { skills: "./skills/" } : {}),
        ...(hasBundle ? { mcpServers: "./.mcp.json" } : {}),
        ...(hasCommandHooks ? { hooks: "./hooks/hooks.json" } : {}),
        interface: {
          displayName: pluginName,
          shortDescription: "claude-kit workflow",
          longDescription: description,
          ...(owner ? { developerName: owner.name } : {}),
          category: "Developer Tools",
          capabilities: [
            ...(hasSkills ? ["Skills"] : []),
            ...(hasBundle ? ["MCP tools"] : []),
            ...(hasCommandHooks ? ["Lifecycle hooks"] : []),
          ],
        },
      });
      if (hasBundle) {
        writeJson(join(stagedFolder, ".mcp.json"), {
          mcpServers: {
            [pluginName]: {
              command: "node",
              args: [`\${PLUGIN_ROOT}/${target.bundleName}`],
            },
          },
        });
      }
    },
  },
  crush: {
    bundleName: "plugin-host-server.mjs",
    starterName: "serveOpenCodePlugin",
    commandFolder: "commands",
    argumentsPlaceholder: "$ARGUMENTS",
    hookBundle: CRUSH_HOOK_BUNDLE,
    writeManifest: () => {},
  },
};

const buildEntry = async (
  pluginName: string,
  stagedFolder: string,
  bundleName: string,
  pluginLines: string[]
) => {
  const entryPath = join(stagedFolder, ENTRY_NAME);
  writeFileSync(
    entryPath,
    [
      `import { dirname } from "node:path";`,
      `import { fileURLToPath } from "node:url";`,
      ...pluginLines,
      "",
    ].join("\n")
  );
  try {
    const bundle = await Bun.build({
      entrypoints: [entryPath],
      target: "node",
      format: "esm",
      outdir: stagedFolder,
      naming: bundleName,
      jsx: { runtime: "classic", factory: "h", fragment: "Fragment" },
    });
    if (!bundle.success) {
      throw new Error(
        `Could not bundle ${pluginName}: ${bundle.logs.join("\n")}`
      );
    }
  } finally {
    rmSync(entryPath);
  }
};

const importStarter = (starterName: string) =>
  `import { ${starterName} } from ${JSON.stringify(join(HOST_FOLDER, "targets.ts"))};`;

const bundlePlugin = (
  pluginName: string,
  hooksModulePath: string,
  stagedFolder: string,
  target: Target
) =>
  buildEntry(pluginName, stagedFolder, target.bundleName, [
    `import { register } from ${JSON.stringify(hooksModulePath)};`,
    importStarter(target.starterName),
    `const plugin = { pluginName: ${JSON.stringify(pluginName)}, pluginRoot: dirname(fileURLToPath(import.meta.url)), register };`,
    target.exportsStarter
      ? `export default ${target.starterName}(plugin);`
      : `await ${target.starterName}(plugin);`,
  ]);

const bundleHooks = (
  pluginName: string,
  stagedFolder: string,
  hookBundle: HookBundle
) =>
  buildEntry(pluginName, stagedFolder, hookBundle.composeBundleName(pluginName), [
    importStarter(hookBundle.starterName),
    `const pluginRoot = ${hookBundle.isInstalledOutsidePlugin ? JSON.stringify(stagedFolder) : "dirname(fileURLToPath(import.meta.url))"};`,
    `const hookHost = { pluginName: ${JSON.stringify(pluginName)}, pluginRoot };`,
    hookBundle.startStatement,
  ]);

const findHostedHookBundle = (pluginFolder: string, target: Target) =>
  target.hookBundle !== undefined &&
  existsSync(join(pluginFolder, target.hookBundle.hooksPath)) &&
  readJson(join(pluginFolder, target.hookBundle.hooksPath)).hooks !== undefined
    ? target.hookBundle
    : undefined;

const removeUnhostedHooks = (
  stagedFolder: string,
  hostedHooksPath: string | undefined,
  target: Target
) => {
  const keepsCommandHooks =
    hostedHooksPath === CLAUDE_HOOKS_PATH ||
    (target.commandsAreSkills === true && hasCommandHooksFile(stagedFolder));
  if (!keepsCommandHooks) {
    rmSync(join(stagedFolder, CLAUDE_HOOKS_PATH), { force: true });
  }
  if (!hostedHooksPath?.startsWith(PORTABLE_HOOK_FOLDER)) {
    rmSync(join(stagedFolder, PORTABLE_HOOK_FOLDER), {
      recursive: true,
      force: true,
    });
  }
};

const describeStagedPlugin = async (
  pluginName: string,
  hooksModulePath: string,
  stagedFolder: string
): Promise<PluginDescription> => {
  const { register } = await import(hooksModulePath);
  const host = await startHostedPlugin({
    pluginName,
    pluginRoot: stagedFolder,
    register,
    storeFolder: mkdtempSync(join(tmpdir(), "plugin-host-describe-")),
  });
  return describePlugin(host);
};

const composeRunToolBody = (
  command: PluginDescription["commands"][number],
  argumentsPlaceholder: string
) =>
  [
    `Call the \`${command.toolName}\` tool once, with \`args\` set to the exact text inside the <arguments> tags below, or an empty string when there is none. Then do what the tool's reply says: show its text to the user, and carry out any instructions it gives.`,
    "",
    "<arguments>",
    argumentsPlaceholder,
    "</arguments>",
    "",
  ].join("\n");

const composeRunToolCommand = (
  command: PluginDescription["commands"][number],
  argumentsPlaceholder: string
) =>
  [
    "---",
    `description: ${JSON.stringify(command.description)}`,
    ...(command.argumentHint
      ? [`argument-hint: ${JSON.stringify(command.argumentHint)}`]
      : []),
    "---",
    "",
    composeRunToolBody(command, argumentsPlaceholder),
  ].join("\n");

const stageCommands = (
  pluginName: string,
  pluginFolder: string,
  stagedFolder: string,
  description: PluginDescription,
  target: Target
) => {
  const portableFolder = join(pluginFolder, PORTABLE_COMMAND_FOLDER);
  const portableFileNames = existsSync(portableFolder)
    ? readdirSync(portableFolder).filter((fileName) => fileName.endsWith(".md"))
    : [];
  const portableTexts = portableFileNames.map((fileName) =>
    readFileSync(join(portableFolder, fileName), "utf8").replaceAll(
      PORTABLE_ARGUMENTS_PLACEHOLDER,
      target.argumentsPlaceholder
    )
  );
  const generatedCommands = description.commands.filter(
    (command) => !portableFileNames.includes(`${command.name}.md`)
  );
  rmSync(join(stagedFolder, PORTABLE_COMMAND_FOLDER), {
    recursive: true,
    force: true,
  });
  const commandFolder = join(stagedFolder, target.commandFolder);
  if (portableFileNames.length + generatedCommands.length > 0) {
    mkdirSync(commandFolder, { recursive: true });
  }

  portableFileNames.forEach((fileName, fileIndex) => {
    const commandName = fileName.slice(0, -".md".length);
    const text = portableTexts[fileIndex]!;
    if (!target.commandsAreSkills) {
      writeFileSync(join(commandFolder, fileName), text);
      return;
    }
    const { description: commandDescription, body } = splitFrontmatter(text);
    writeSkill(
      join(commandFolder, `${pluginName}-${commandName}`),
      `${pluginName}-${commandName}`,
      commandDescription ?? `Run /${commandName} from ${pluginName}.`,
      body
    );
  });
  for (const command of generatedCommands) {
    if (target.commandsAreSkills) {
      writeSkill(
        join(commandFolder, `${pluginName}-${command.name}`),
        `${pluginName}-${command.name}`,
        command.description,
        composeRunToolBody(command, target.argumentsPlaceholder)
      );
    } else {
      writeFileSync(
        join(commandFolder, `${command.name}.md`),
        composeRunToolCommand(command, target.argumentsPlaceholder)
      );
    }
  }
  return { portableTexts, generatedCommands };
};

const stageContextSkills = (pluginName: string, stagedFolder: string) => {
  for (const sourceFolder of ["context", "output-styles"]) {
    const folder = join(stagedFolder, sourceFolder);
    if (!existsSync(folder)) continue;
    for (const fileName of readdirSync(folder)) {
      if (!fileName.endsWith(".md")) continue;
      const baseName = fileName.slice(0, -".md".length);
      const { description, body } = splitFrontmatter(
        readFileSync(join(folder, fileName), "utf8")
      );
      writeSkill(
        join(stagedFolder, "skills", `${pluginName}-${baseName}`),
        `${pluginName}-${baseName}`,
        description ??
          `Apply the ${baseName} guidance from ${pluginName} when it is relevant to the user's request.`,
        body
      );
    }
  }
};

const findTarget = (targetName: string) => {
  const target = TARGETS[targetName as TargetName];
  if (!target) {
    throw new Error(`Unknown target ${targetName}: use ${Object.keys(TARGETS).join(", ")}.`);
  }
  return target;
};

const mentionsPluginTools = (portableTexts: string[], pluginName: string) =>
  portableTexts.some((portableText) =>
    portableText.includes(`mcp__${pluginName}__`)
  );

const stagePlugin = async (
  targetName: string,
  pluginFolder: string,
  stagedFolder: string
) => {
  const target = findTarget(targetName);
  const { name: pluginName, version: pluginVersion } = readJson(
    join(pluginFolder, ".claude-plugin", "plugin.json")
  );
  const hooksFilePath = join(pluginFolder, CLAUDE_HOOKS_PATH);
  const hooksFile: HooksFile = existsSync(hooksFilePath)
    ? readJson(hooksFilePath)
    : {};
  const [hooksModule] = hooksFile.modules ?? [];
  const hooksModulePath = hooksModule
    ? resolve(pluginFolder, "hooks", hooksModule)
    : undefined;
  const hostedHookBundle = findHostedHookBundle(pluginFolder, target);

  const description: PluginDescription = hooksModulePath
    ? await describeStagedPlugin(pluginName, hooksModulePath, stagedFolder)
    : { name: pluginName, toolNames: [], commands: [] };
  const { portableTexts, generatedCommands } = stageCommands(
    pluginName,
    pluginFolder,
    stagedFolder,
    description,
    target
  );
  if (target.commandsAreSkills) {
    stageContextSkills(pluginName, stagedFolder);
  }
  const hasBundle =
    hooksModulePath !== undefined &&
    (description.toolNames.length > description.commands.length ||
      generatedCommands.length > 0 ||
      mentionsPluginTools(portableTexts, pluginName));

  if (hooksModulePath !== undefined && hasBundle) {
    await bundlePlugin(pluginName, hooksModulePath, stagedFolder, target);
  }
  if (hostedHookBundle) {
    await bundleHooks(pluginName, stagedFolder, hostedHookBundle);
  }
  removeUnhostedHooks(stagedFolder, hostedHookBundle?.hooksPath, target);
  target.writeManifest({
    pluginName,
    pluginVersion,
    stagedFolder,
    hasBundle,
    hasHookBundle: hostedHookBundle !== undefined,
    target,
  });
  return pluginName as string;
};

type Installer = (
  installArguments: string[],
  pluginName: string,
  stagedFolder: string
) => Promise<void>;

const INSTALLERS: Partial<Record<TargetName, Installer>> = {
  crush: async ([configFolder = ""], pluginName, stagedFolder) =>
    (await import("./crush-install")).installPlugin(
      configFolder,
      pluginName,
      stagedFolder
    ),
  opencode: async ([configFolder = "", majorVersion = "2"], pluginName, stagedFolder) =>
    (await import("./opencode-install")).installPlugin(
      configFolder,
      pluginName,
      stagedFolder,
      Number(majorVersion)
    ),
};

const [targetName = "", pluginFolder = "", stagedFolder = "", ...rest] =
  process.argv.slice(2);
const pluginName = await stagePlugin(
  targetName,
  resolve(pluginFolder),
  resolve(stagedFolder)
);
if (rest[0] === "--install") {
  const installer = INSTALLERS[targetName as TargetName];
  if (!installer) throw new Error(`${targetName} has no installer.`);
  await installer(rest.slice(1), pluginName, resolve(stagedFolder));
}
process.exit(0);
