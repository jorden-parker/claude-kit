import { homedir } from "node:os";
import { join } from "node:path";
import { createMcpConnection, serveMcp } from "./mcp-server";
import {
  createPiExtension,
  startHostedPlugin,
  type HostedPlugin,
} from "./pi-extension";

export { runCrushHooks } from "./crush-hooks";
export { createOpenCodeHookPlugin } from "./opencode-hooks";
export { createPiHookExtension } from "./pi-hooks";

type BundledPlugin = Omit<HostedPlugin, "storeFolder">;

const STORE_FOLDER = "claude-kit-store";

const findQwenStoreFolder = () =>
  join(process.env.QWEN_HOME ?? join(homedir(), ".qwen"), STORE_FOLDER);

const findPiStoreFolder = () =>
  join(
    process.env.PI_CODING_AGENT_DIR ?? join(homedir(), ".pi", "agent"),
    STORE_FOLDER
  );

const serveMcpPlugin = async (plugin: BundledPlugin, storeFolder: string) => {
  const connection = createMcpConnection();
  return serveMcp(
    await startHostedPlugin({
      ...plugin,
      storeFolder,
      askQuestion: connection.askQuestion,
    }),
    connection
  );
};

const findStoreBesidePlugin = (plugin: BundledPlugin) =>
  join(plugin.pluginRoot, "..", "..", STORE_FOLDER);

export const serveQwenPlugin = (plugin: BundledPlugin) =>
  serveMcpPlugin(plugin, findQwenStoreFolder());

export const serveOpenCodePlugin = (plugin: BundledPlugin) =>
  serveMcpPlugin(plugin, findStoreBesidePlugin(plugin));

export const serveCodexPlugin = (plugin: BundledPlugin) =>
  serveMcpPlugin(plugin, process.env.PLUGIN_DATA ?? findStoreBesidePlugin(plugin));

export const createPiPluginExtension = (plugin: BundledPlugin) =>
  createPiExtension({ ...plugin, storeFolder: findPiStoreFolder() });
