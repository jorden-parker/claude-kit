export const REPOSITORY_AGENT_TYPES: readonly string[] = [
  "harness:context-scout",
  "harness:generalist",
  "harness:planner",
  "harness:reviewer",
  "harness:web-researcher",
  "harness:worker",
  "memory:recap",
  "planner:small-plan-implementer",
  "planner:small-plan-reviewer",
  "prompt-optimizer:rewriter",
  "root-cause:investigator",
];

const LEGACY_AGENT_ALIASES: Record<string, string> = {
  "harness:context-scout": "guards:context-scout",
  "harness:generalist": "guards:generalist",
  "harness:planner": "guards:planner",
  "harness:reviewer": "guards:reviewer",
  "harness:web-researcher": "guards:web-researcher",
  "harness:worker": "guards:worker",
  "memory:recap": "handoff:recap",
  "planner:small-plan-implementer": "small-plans:small-plan-implementer",
  "planner:small-plan-reviewer": "small-plans:small-plan-reviewer",
};

type SpawnDecision = { deny: string } | { model?: string };

export function isRepositoryAgent(agentType: string | undefined): boolean {
  return agentType !== undefined && REPOSITORY_AGENT_TYPES.includes(agentType);
}

export function describeBlockedAgent(agentType: string | undefined): string {
  const blocked =
    agentType === undefined
      ? "A call with no subagent_type is denied"
      : `The agent type "${agentType}" is denied`;
  return `${blocked}; only this repository's agents run: ${REPOSITORY_AGENT_TYPES.join(", ")}. Use harness:context-scout for lookups, harness:worker for edits and checks, harness:web-researcher for the web, harness:generalist for anything else.`;
}

export function parseSavedModels(text: string): Record<string, string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return {};
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(parsed).filter(([, model]) => typeof model === "string")
  );
}

export function resolveSpawn(
  agentType: string,
  savedModels: Record<string, string>
): SpawnDecision {
  if (!isRepositoryAgent(agentType)) {
    return { deny: describeBlockedAgent(agentType) };
  }
  const legacyKey = LEGACY_AGENT_ALIASES[agentType];
  const model = Object.hasOwn(savedModels, agentType)
    ? savedModels[agentType]
    : legacyKey && Object.hasOwn(savedModels, legacyKey)
      ? savedModels[legacyKey]
      : undefined;
  return model ? { model } : {};
}
