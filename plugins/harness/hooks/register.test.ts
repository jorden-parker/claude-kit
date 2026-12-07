import { expect, test } from "bun:test";
import { DEFERRED_BUILTIN_TOOLS, register } from "./register.ts";

type Handler = (engine: any, event: any, next: (e: any) => any) => any;

function collectHandlers() {
  const handlers: { event: string; matcher?: any; handler: Handler }[] = [];
  register(
    ((event: string, matcherOrHandler: any, maybeHandler?: any) => {
      if (typeof matcherOrHandler === "function") {
        handlers.push({ event, handler: matcherOrHandler });
      } else {
        handlers.push({
          event,
          matcher: matcherOrHandler,
          handler: maybeHandler,
        });
      }
    }) as any,
    {}
  );
  return handlers;
}

test("tool.describe defers rarely used built-in tools behind ToolSearch", async () => {
  const describeHandler = collectHandlers().find(
    (entry) => entry.event === "tool.describe"
  )!.handler;
  const deferred = await describeHandler(
    {},
    { tool: "NotebookEdit", description: "Edit notebooks" },
    (event: any) => Promise.resolve({ description: event.description })
  );
  expect(deferred).toEqual({
    description: "Edit notebooks",
    isDeferred: true,
  });
  const kept = await describeHandler(
    {},
    { tool: "Read", description: "Read files" },
    (event: any) => Promise.resolve({ description: event.description })
  );
  expect(kept).toEqual({ description: "Read files" });
  expect(DEFERRED_BUILTIN_TOOLS.has("CronCreate")).toBe(true);
});

test("agent.offer hides non-repository agents and allows repository agents", async () => {
  const offerHandler = collectHandlers().find(
    (entry) => entry.event === "agent.offer"
  )!.handler;
  const hidden = await offerHandler({}, { agent: "Explore" }, () => ({
    isOffered: true,
  }));
  expect(hidden).toEqual({ isOffered: false });
  const allowed = await offerHandler({}, { agent: "harness:worker" }, () => ({
    isOffered: true,
  }));
  expect(allowed).toEqual({ isOffered: true });
});

test("prompt.attachment drops todo_reminder attachments", () => {
  const attachment = collectHandlers().find(
    (entry) =>
      entry.event === "prompt.attachment" &&
      entry.matcher?.type === "todo_reminder"
  );
  expect(attachment).toBeDefined();
  expect(
    attachment!.handler({}, { type: "todo_reminder" }, () => null)
  ).toEqual({ text: null });
});

test.each([
  ["http://127.0.0.1:11434", "", "qwen4:35b-a3b"],
  ["https://api.anthropic.com", "", "sonnet"],
  ["http://localhost:8435", "", "sonnet"],
  ["http://localhost:11434", "1", "sonnet"],
])(
  "agent.spawn isolates Ollama choices for %s (Bedrock %s)",
  async (url, bedrock, expected) => {
    const spawn = collectHandlers().find(
      (entry) => entry.event === "agent.spawn"
    )!.handler;
    const result = await spawn(
      {
        env: {
          get: async (key: string) =>
            ({
              HOME: "/home/test",
              ANTHROPIC_BASE_URL: url,
              CLAUDE_CODE_USE_BEDROCK: bedrock,
            })[key],
        },
        fs: {
          read: async (path: string) =>
            JSON.stringify({
              "harness:context-scout": path.endsWith("agent-models-ollama.json")
                ? "qwen4:35b-a3b"
                : "sonnet",
            }),
        },
        http: {
          fetch: async () => ({
            status: 200,
            text: '{"models":[{"name":"qwen4:35b-a3b"}]}',
          }),
        },
      },
      { subagentType: "harness:context-scout", model: "haiku" },
      (event) => event
    );
    expect(result.model).toBe(expected);
  }
);

test("local session blocks paid, cloud-backed and unavailable model requests", async () => {
  const step = collectHandlers().find(
    (entry) => entry.event === "turn.step"
  )!.handler;
  const engine = {
    env: {
      get: async (key: string) =>
        key === "ANTHROPIC_BASE_URL" ? "http://127.0.0.1:11434" : undefined,
    },
    http: {
      fetch: async () => ({
        status: 200,
        text: JSON.stringify({
          models: [
            { name: "qwen4:35b-a3b" },
            { name: "remote:latest", remote_host: "https://ollama.com" },
          ],
        }),
      }),
    },
  };
  const request = async (model: string) => {
    const stream = step(engine, { model }, async function* () {
      return "sent";
    });
    return (await stream.next()).value;
  };
  for (const model of ["claude-haiku-4-5", "remote:latest", "missing:latest"]) {
    expect((await request(model)).usage).toBeNull();
  }
  expect(await request("qwen4:35b-a3b")).toBe("sent");
  engine.http.fetch = async () => {
    throw new Error("offline");
  };
  expect((await request("qwen4:35b-a3b")).usage).toBeNull();
});

test("Ollama agent with no saved model cannot spawn on a paid alias", async () => {
  const spawn = collectHandlers().find(
    (entry) => entry.event === "agent.spawn"
  )!.handler;
  const result = await spawn(
    {
      env: {
        get: async (key: string) =>
          key === "ANTHROPIC_BASE_URL" ? "http://localhost:11434" : undefined,
      },
      http: { fetch: async () => ({ status: 200, text: '{"models":[]}' }) },
    },
    { subagentType: "harness:context-scout", model: "haiku" },
    () => {
      throw new Error("must not spawn");
    }
  );
  expect(result.deny).toContain("claude-kit agent-models -ollama");
});
