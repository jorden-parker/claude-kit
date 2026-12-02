import {
  isKebabName,
  listBareKebabWords,
  listCodeNames,
  titleCaseCompound,
  toNamePattern,
} from "./code-names";
import { capitalizeWord, listPlainWords, type TitleTerms } from "./title-case";

export type TitledNote = { title: string; text: string };
export type TermCandidate = {
  word: string;
  choices: string[];
  example: string;
  useCount: number;
  isName: boolean;
};
type NameEvidence = { bareCount: number; tickedCount: number; example: string };
type Evidence = {
  forms: Map<string, number>;
  codeCount: number;
  titleCount: number;
  example: string;
};

const MAX_CHOICES = 4;
const MIN_EVIDENCE = 2;
const MAX_COMMAND_WORDS = 4;
const SNIPPET_MARGIN = 24;
const FRONT_MATTER = /^---\n[\s\S]*?\n---\n/;
const FENCED_BLOCK = /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[^\n]*$/gm;
const CODE_SPAN = /`([^`\n]+)`/g;
const PROSE_WORD =
  /(?<![\w./\\-])[A-Za-z][A-Za-z0-9]*(?![\w/\\-]|\.[A-Za-z0-9])/g;
const INNER_CAPITAL = /^.+[A-Z]/;
const ABBREVIATION_SHAPE = /^[b-df-hj-np-tv-xz]{2,5}$/;

const toEvidenceText = (note: TitledNote) => {
  const text = note.text.replace(/\r\n?/g, "\n");
  const body = text.replace(FRONT_MATTER, "");
  return (body === text ? text : `${note.title}\n${body}`).replace(
    FENCED_BLOCK,
    ""
  );
};

const countOne = (counts: Map<string, number>, key: string) =>
  counts.set(key, (counts.get(key) ?? 0) + 1);

const gatherEvidence = (notes: TitledNote[], terms: TitleTerms) => {
  const evidenceByWord = new Map<string, Evidence>();
  for (const note of notes)
    for (const word of new Set(
      listPlainWords(note.title, terms).map((plain) => plain.toLowerCase())
    )) {
      const evidence = evidenceByWord.get(word) ?? {
        forms: new Map<string, number>(),
        codeCount: 0,
        titleCount: 0,
        example: note.title,
      };
      evidence.titleCount += 1;
      evidenceByWord.set(word, evidence);
    }
  for (const note of notes) {
    const unfenced = toEvidenceText(note);
    for (const [, span = ""] of unfenced.matchAll(CODE_SPAN)) {
      const [command = "", ...commandArguments] = span.split(/\s+/);
      const evidence = evidenceByWord.get(command);
      const isWholeSpan = span === span.trim();
      const isShortCommand =
        commandArguments.length > 0 &&
        commandArguments.length < MAX_COMMAND_WORDS;
      if (evidence && isWholeSpan && isShortCommand) evidence.codeCount += 1;
    }
    for (const [form] of unfenced.replace(CODE_SPAN, " ").matchAll(PROSE_WORD))
      if (evidenceByWord.has(form.toLowerCase()))
        countOne(evidenceByWord.get(form.toLowerCase())!.forms, form);
  }
  return evidenceByWord;
};

const findDominantCasing = (forms: Map<string, number>) => {
  const proseCount = [...forms.values()].reduce((sum, count) => sum + count, 0);
  const [form = "", count = 0] =
    [...forms]
      .filter(([candidate]) => INNER_CAPITAL.test(candidate))
      .sort((a, b) => b[1] - a[1])[0] ?? [];
  return count >= MIN_EVIDENCE && count * 2 > proseCount ? form : "";
};

const listChoices = (
  word: string,
  evidence: Evidence,
  isProjectName: boolean
) => {
  const proseCount = [...evidence.forms.values()].reduce(
    (sum, count) => sum + count,
    0
  );
  const dominantCasing = findDominantCasing(evidence.forms);
  const isCommand =
    evidence.codeCount >= MIN_EVIDENCE && evidence.codeCount >= proseCount;
  const isAbbreviation = ABBREVIATION_SHAPE.test(word);
  if (!dominantCasing && !isCommand && !isAbbreviation && !isProjectName)
    return [];
  return [
    ...new Set([
      ...(dominantCasing ? [dominantCasing] : []),
      ...(isCommand ? [word] : []),
      ...(isAbbreviation ? [word.toUpperCase(), word] : []),
      capitalizeWord(word),
      ...(isProjectName ? [word] : []),
    ]),
  ].slice(0, MAX_CHOICES);
};

const byUseThenWord = (a: TermCandidate, b: TermCandidate) =>
  b.useCount - a.useCount || a.word.localeCompare(b.word);

const findCasingCandidates = (
  notes: TitledNote[],
  terms: TitleTerms,
  projectNames: string[]
): TermCandidate[] => {
  const knownProjects = new Set(projectNames.map((name) => name.toLowerCase()));
  return [...gatherEvidence(notes, terms)]
    .map(([word, evidence]) => ({
      word,
      choices: listChoices(word, evidence, knownProjects.has(word)),
      example: evidence.example,
      useCount: evidence.titleCount,
      isName: false,
    }))
    .filter((candidate) => candidate.choices.length > 1)
    .sort(byUseThenWord);
};

const toSnippet = (line: string, word: string) => {
  const wordStart = toNamePattern([word])?.exec(line)?.index ?? 0;
  const start = Math.max(0, wordStart - SNIPPET_MARGIN);
  const end = wordStart + word.length + SNIPPET_MARGIN;
  return `${start > 0 ? "…" : ""}${line.slice(start, end).trim()}${end < line.length ? "…" : ""}`;
};

const gatherNameEvidence = (notes: TitledNote[]) => {
  const evidenceByWord = new Map<string, NameEvidence>();
  const evidenceOf = (word: string) => {
    const evidence = evidenceByWord.get(word) ?? {
      bareCount: 0,
      tickedCount: 0,
      example: "",
    };
    evidenceByWord.set(word, evidence);
    return evidence;
  };
  for (const note of notes)
    for (const line of toEvidenceText(note).split("\n")) {
      for (const [, span = ""] of line.matchAll(CODE_SPAN))
        if (isKebabName(span)) evidenceOf(span).tickedCount += 1;
      for (const word of listBareKebabWords(line)) {
        const evidence = evidenceOf(word);
        evidence.bareCount += 1;
        evidence.example ||= toSnippet(line, word);
      }
    }
  return evidenceByWord;
};

const findNameCandidates = (
  notes: TitledNote[],
  terms: TitleTerms,
  projectNames: string[]
): TermCandidate[] => {
  const knownNames = new Set(listCodeNames(terms.values(), projectNames));
  return [...gatherNameEvidence(notes)]
    .filter(
      ([word, evidence]) =>
        evidence.bareCount > 0 &&
        evidence.tickedCount > 0 &&
        !knownNames.has(word) &&
        !terms.has(word)
    )
    .map(([word, evidence]) => ({
      word,
      choices: [
        `\`${word}\` (a name)`,
        `${titleCaseCompound(word)} (ordinary words)`,
      ],
      example: evidence.example,
      useCount: evidence.bareCount,
      isName: true,
    }))
    .sort(byUseThenWord);
};

export const findTermCandidates = (
  notes: TitledNote[],
  terms: TitleTerms,
  projectNames: string[] = []
): TermCandidate[] => [
  ...findCasingCandidates(notes, terms, projectNames),
  ...findNameCandidates(notes, terms, projectNames),
];
