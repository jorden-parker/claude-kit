import type { EngineInterface } from "claude-code";

export type TitleTerms = ReadonlyMap<string, string>;

export const BUILT_IN_TITLE_TERMS = [
  "ADHD",
  "AI",
  "API",
  "ASCII",
  "AWS",
  "CD",
  "CI",
  "CLI",
  "CORS",
  "CPU",
  "CRUD",
  "CSRF",
  "CSS",
  "CSV",
  "DB",
  "DNS",
  "E2E",
  "FAQ",
  "GCP",
  "GPU",
  "GUI",
  "HTML",
  "HTTP",
  "HTTPS",
  "ID",
  "IDE",
  "IP",
  "JSON",
  "JSONL",
  "JWT",
  "KPI",
  "LLM",
  "MCP",
  "MLX",
  "MVP",
  "OK",
  "OS",
  "PDF",
  "PID",
  "PNG",
  "PR",
  "QA",
  "RAM",
  "README",
  "RPC",
  "SDK",
  "SQL",
  "SSH",
  "SSL",
  "SSO",
  "SVG",
  "TCP",
  "TDD",
  "TLS",
  "TOML",
  "TTL",
  "TUI",
  "UDP",
  "UI",
  "URI",
  "URL",
  "UTC",
  "UUID",
  "UX",
  "VM",
  "WIP",
  "XML",
  "XSS",
  "YAML",
  "AGENTS.md",
  "CLAUDE.md",
  "ChatGPT",
  "DevOps",
  "GitHub",
  "GitLab",
  "GraphQL",
  "JavaScript",
  "MongoDB",
  "MySQL",
  "Node.js",
  "OAuth",
  "OpenAI",
  "OpenCode",
  "PostgreSQL",
  "README.md",
  "SKILL.md",
  "SQLite",
  "TypeScript",
  "WebSocket",
  "YouTube",
  "gRPC",
  "gh",
  "iOS",
  "iPad",
  "iPhone",
  "macOS",
  "npm",
  "pnpm",
  "Built-In",
  "Dry-Run",
  "End-to-End",
  "Follow-Up",
  "One-Line",
  "Opt-In",
  "Opt-Out",
  "Read-Only",
  "Real-Time",
  "Sign-In",
  "Sign-Up",
];

const SMALL_WORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "but",
  "or",
  "nor",
  "for",
  "so",
  "yet",
  "as",
  "at",
  "by",
  "in",
  "of",
  "on",
  "to",
  "up",
  "via",
  "vs",
]);
const TERMS_HOME_FILE = ".config/claude-kit/title-terms.txt";
const CODE_SPAN = /(`[^`]*`)/;
const SPACING = /(\s+)/;
const LEADING_PUNCTUATION = /^[("'[{“‘]*/;
const TRAILING_PUNCTUATION = /(['’]s)?[)\]}"'”’.,:;!?…]*$/;
const SLASH_COMPOUND = /^\p{L}+(\/\p{L}+)+$/u;
const CODE_START = /^[/~.$@#-]/;
const CODE_CHARACTER = /[_\\=(:/]|\.[A-Za-z0-9]/;
const UPPERCASE_LETTER = /\p{Lu}/u;

const toTermMap = (terms: string[]): TitleTerms =>
  new Map(terms.map((term) => [term.toLowerCase(), term]));

const BUILT_IN_TERM_MAP = toTermMap(BUILT_IN_TITLE_TERMS);

export const parseTitleTerms = (text: string) =>
  text
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#") && !/\s/.test(line));

export const mergeTitleTerms = (userTerms: string[]): TitleTerms =>
  toTermMap([...BUILT_IN_TITLE_TERMS, ...userTerms]);

export async function resolveTitleTermsFile(engine: EngineInterface) {
  return (
    (await engine.env.get("TITLE_TERMS_FILE")) ||
    `${(await engine.env.get("HOME")) ?? ""}/${TERMS_HOME_FILE}`
  );
}

export async function loadTitleTerms(engine: EngineInterface) {
  const termsFile = await resolveTitleTermsFile(engine);
  const text = await engine.fs.read(termsFile).catch(() => "");
  return mergeTitleTerms(parseTitleTerms(String(text ?? "")));
}

const isCodeLike = (core: string) =>
  CODE_START.test(core) ||
  CODE_CHARACTER.test(core) ||
  UPPERCASE_LETTER.test(core.slice(1)) ||
  (core.includes("-") && core === core.toLowerCase());

const capitalize = (core: string) => {
  const [first = ""] = Array.from(core);
  const upper = first.toUpperCase();
  return upper.length === first.length
    ? upper + core.slice(first.length)
    : core;
};

const caseCore = (
  core: string,
  terms: TitleTerms,
  canLowerSmallWord: boolean
): string => {
  const lower = core.toLowerCase();
  const term = terms.get(lower);
  if (term) return term;
  if (SLASH_COMPOUND.test(core))
    return core
      .split("/")
      .map((part) => caseCore(part, terms, false))
      .join("/");
  if (isCodeLike(core)) return core;
  if (canLowerSmallWord && SMALL_WORDS.has(lower)) return lower;
  return capitalize(core);
};

const splitWord = (word: string) => {
  const leading = LEADING_PUNCTUATION.exec(word)?.[0] ?? "";
  const unled = word.slice(leading.length);
  const trailing = TRAILING_PUNCTUATION.exec(unled)?.[0] ?? "";
  return {
    leading,
    core: unled.slice(0, unled.length - trailing.length),
    trailing,
  };
};

const caseWord = (
  word: string,
  terms: TitleTerms,
  canLowerSmallWord: boolean
) => {
  const { leading, core, trailing } = splitWord(word);
  return core
    ? leading + caseCore(core, terms, canLowerSmallWord) + trailing
    : word;
};

const isCodeSpan = (token: string) =>
  token.length > 1 && token.startsWith("`") && token.endsWith("`");

const splitTokens = (title: string) =>
  title
    .split(CODE_SPAN)
    .flatMap((segment, index) =>
      index % 2 === 1 ? [segment] : segment.split(SPACING)
    )
    .filter((token) => token !== "");

export const caseTitle = (
  title: string,
  terms: TitleTerms = BUILT_IN_TERM_MAP
) => {
  const tokens = splitTokens(title);
  const wordIndexes = tokens.flatMap((token, index) =>
    token.trim() === "" ? [] : [index]
  );
  const firstWordIndex = wordIndexes[0];
  const lastWordIndex = wordIndexes[wordIndexes.length - 1];
  let isAfterColon = false;
  return tokens
    .map((token, index) => {
      if (token.trim() === "") return token;
      const isEdgeWord = index === firstWordIndex || index === lastWordIndex;
      const canLowerSmallWord = !isEdgeWord && !isAfterColon;
      isAfterColon = token.endsWith(":");
      return isCodeSpan(token)
        ? token
        : caseWord(token, terms, canLowerSmallWord);
    })
    .join("");
};

export const capitalizeWord = capitalize;

export const listPlainWords = (
  title: string,
  terms: TitleTerms = BUILT_IN_TERM_MAP
) =>
  splitTokens(title)
    .filter((token) => token.trim() !== "" && !isCodeSpan(token))
    .map((token) => splitWord(token).core)
    .flatMap((core) => (SLASH_COMPOUND.test(core) ? core.split("/") : [core]))
    .filter(
      (core) =>
        /\p{L}/u.test(core) &&
        !terms.has(core.toLowerCase()) &&
        !isCodeLike(core) &&
        !SMALL_WORDS.has(core.toLowerCase())
    );
