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
