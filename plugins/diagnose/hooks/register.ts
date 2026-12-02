import type { Register } from "claude-code";

const DIAGNOSE_COMMAND_PREFIXES = ["/diagnose ", "/diagnose:diagnose "];
const SUBCOMMAND_SUGGESTIONS = [
  {
    text: "fix",
    description: "Fix the cause in this session, whatever the size",
  },
  {
    text: "plan",
    description: "Save the fix as small plans and change no file",
  },
];

export const register: Register = (on) => {
  on("prompt.autocomplete", async (_, e, next) => {
    const isFirstDiagnoseArgument = DIAGNOSE_COMMAND_PREFIXES.some(
      (prefix) =>
        e.text.startsWith(prefix) &&
        e.text.slice(prefix.length, e.start).trim() === ""
    );
    if (!isFirstDiagnoseArgument) return next(e);
    const { suggestions } = await next(e);
    const matchingRoutes = SUBCOMMAND_SUGGESTIONS.filter((route) =>
      route.text.startsWith(e.token)
    );
    return { suggestions: [...suggestions, ...matchingRoutes] };
  });
};
