const KEBAB_SOURCE = "[a-z][a-z0-9]*(?:-[a-z0-9]+)+";
const KEBAB_NAME = new RegExp(`^${KEBAB_SOURCE}$`);
const NUMERIC_PIECE = /(^|-)\d+(-|$)/;
const NOT_INSIDE_CODE_BEFORE = "(?<![\\w./\\\\`@#:~=\\[-])";
const NOT_INSIDE_CODE_AFTER = "(?![\\w/\\\\`@=\\]-]|\\.[A-Za-z0-9]|:\\S)";
const UNTOUCHED_SPAN = /(`[^`]*`|\]\([^)]*\)|<[^>\s]+>)/;
const SMALL_COMPOUND_PARTS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "to",
  "of",
  "in",
  "on",
  "by",
  "for",
  "at",
]);

const toBoundedPattern = (source: string) =>
  new RegExp(
    `${NOT_INSIDE_CODE_BEFORE}(?:${source})${NOT_INSIDE_CODE_AFTER}`,
    "g"
  );

const BARE_KEBAB_WORD = toBoundedPattern(KEBAB_SOURCE);

export const isKebabName = (word: string) =>
  KEBAB_NAME.test(word) && !NUMERIC_PIECE.test(word);

export const listCodeNames = (
  terms: Iterable<string>,
  projectNames: string[]
) =>
  [...new Set([...terms, ...projectNames].filter(isKebabName))].sort(
    (a, b) => b.length - a.length || a.localeCompare(b)
  );

export const toNamePattern = (names: readonly string[]) =>
  names.length ? toBoundedPattern(names.join("|")) : null;

export const wrapNames = (line: string, namePattern: RegExp | null) => {
  if (!namePattern) return line;
  const hasOpenCodeSpan = (line.split("`").length - 1) % 2 === 1;
  if (hasOpenCodeSpan) return line;
  return line
    .split(UNTOUCHED_SPAN)
    .map((part, index) =>
      index % 2 === 1 ? part : part.replace(namePattern, "`$&`")
    )
    .join("");
};

export const listBareKebabWords = (line: string) => {
  const hasOpenCodeSpan = (line.split("`").length - 1) % 2 === 1;
  if (hasOpenCodeSpan) return [];
  return line
    .split(UNTOUCHED_SPAN)
    .filter((_, index) => index % 2 === 0)
    .flatMap((part) => part.match(BARE_KEBAB_WORD) ?? [])
    .filter(isKebabName);
};

export const unwrapNames = (line: string, names: readonly string[]) =>
  names.reduce(
    (unwrapped, name) => unwrapped.split(`\`${name}\``).join(name),
    line
  );

export const titleCaseCompound = (word: string) =>
  word
    .split("-")
    .map((part, index, parts) =>
      SMALL_COMPOUND_PARTS.has(part) && index > 0 && index < parts.length - 1
        ? part
        : part.charAt(0).toUpperCase() + part.slice(1)
    )
    .join("-");
