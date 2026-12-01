import type { Register } from "claude-code";
import {
  autocompleteHandoff,
  registerHandoff,
  startHandoffSession,
} from "./handoff";
import {
  autocompleteProjectNotes,
  registerProjectNotes,
  startProjectNotesSession,
} from "./project-notes";
import {
  autocompleteTidyNotes,
  registerTidyNotes,
  startTidyNotesSession,
} from "./tidy-notes";

export const register: Register = (on, options) => {
  registerHandoff(on, options);
  registerProjectNotes(on, options);
  registerTidyNotes(on, options);

  on("session.start", async ($, e, next) => {
    await startHandoffSession($);
    await startProjectNotesSession($);
    await startTidyNotesSession($);
    return next(e);
  });

  on("prompt.autocomplete", async (_, e, next) => {
    const matchingSubcommands =
      autocompleteHandoff(e) ??
      autocompleteProjectNotes(e) ??
      autocompleteTidyNotes(e);
    if (matchingSubcommands === undefined) return next(e);
    const { suggestions } = await next(e);
    return { suggestions: [...suggestions, ...matchingSubcommands] };
  });
};
