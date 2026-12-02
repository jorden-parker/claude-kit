import { expect, test } from "claude-code/testing";
import { findTitle } from "./tidy-format";
import { findTermCandidates } from "./title-candidates";
import { mergeTitleTerms } from "./title-case";

const terms = mergeTitleTerms([]);
const note = (title: string, body = "") => ({
  title,
  text: `---\ntitle: ${title}\n---\n\n${body}\n`,
});
const wordsOf = (
  notes: { title: string; text: string }[],
  projects?: string[]
) =>
  findTermCandidates(notes, terms, projects).map(
    (candidate) => `${candidate.word}: ${candidate.choices.join(" ")}`
  );

test("a word the notes mostly write with inner capitals is offered in that casing", () => {
  expect(
    wordsOf([
      note("add the foobar check", "FooBar runs first. FooBar is fast."),
    ])
  ).toEqual(["foobar: FooBar Foobar"]);
  expect(
    wordsOf([note("pin the vulkan cache", "VULKAN and VULKAN again.")])
  ).toEqual(["vulkan: VULKAN Vulkan"]);
});

test("a word the notes shout now and then is not offered", () => {
  expect(
    wordsOf([
      note(
        "do not skip the build",
        "It must NOT skip. NOT ever. But it does not, not here and not there."
      ),
    ])
  ).toEqual([]);
});

test("a word the notes run as a command is offered in lowercase first", () => {
  expect(
    wordsOf([
      note("add forge stats", "Run `forge stats` then `forge logs --tail`."),
    ])
  ).toEqual(["forge: forge Forge"]);
});

test("a word in backticks alone, or named more often in prose, is not a command", () => {
  expect(
    wordsOf([note("raise the limit", "Set `limit` and `limit` again.")])
  ).toEqual([]);
  expect(
    wordsOf([
      note(
        "update the docker setup",
        "Run `docker ps` and `docker build .` once. Docker is slow. Docker is big. Docker again."
      ),
    ])
  ).toEqual([]);
});

test("prose between two code spans and a long backticked sentence are not commands", () => {
  expect(
    wordsOf([
      note(
        "merge the personal settings",
        "Keep `a` personal settings `b` and `c` personal files `d`."
      ),
    ])
  ).toEqual([]);
  expect(
    wordsOf([
      note(
        "merge the personal settings",
        "Tests `personal settings leave the hooks alone` and `personal settings carry the same hooks`."
      ),
    ])
  ).toEqual([]);
});

test("a short word with no vowels is offered as an abbreviation", () => {
  expect(wordsOf([note("read the cfg twice")])).toEqual(["cfg: CFG cfg Cfg"]);
  expect(wordsOf([note("try the dry sky")])).toEqual([]);
});

test("a project folder name is offered capitalized or as written", () => {
  expect(
    wordsOf([note("ship the parkour build")], ["Parkour", "other"])
  ).toEqual(["parkour: Parkour parkour"]);
});

test("known terms, code and code blocks are left out", () => {
  expect(
    wordsOf([
      note(
        "fix the api in `cfg` and total_tokens",
        "```\nsetup run\nsetup stop\n```\nSETUP_HOME and setup.sh"
      ),
      note("the setup page"),
    ])
  ).toEqual([]);
});

test("candidates are ordered by how many titles use them and carry an example", () => {
  const candidates = findTermCandidates(
    [note("the cfg file"), note("read the tmp dir"), note("drop tmp files")],
    terms
  );
  expect(candidates.map((candidate) => candidate.word)).toEqual(["tmp", "cfg"]);
  expect(candidates[0]?.useCount).toBe(2);
  expect(candidates[0]?.example).toBe("read the tmp dir");
});

test("a note's title is its front matter title, or a brainstorm's first heading", () => {
  expect(
    findTitle("---\ntitle: add  the api \n---\n\n# Body\n", "handoffs")
  ).toBe("add  the api");
  expect(findTitle("\n# plan: fix it\n\ntext\n", "brainstorm")).toBe(
    "plan: fix it"
  );
  expect(findTitle("# plan: fix it\n", "handoffs")).toBe("");
  expect(findTitle("text\n\n# later\n", "brainstorm")).toBe("");
});

test("a hyphenated word the notes backtick only sometimes is offered as a name", () => {
  const candidates = findTermCandidates(
    [
      note(
        "trim the output",
        "The `bash-trim` hook hides lines. Later bash-trim logs them, and bash-trim counts them."
      ),
      note("check the edits", "edit-check runs alone. `read-guard` runs too."),
    ],
    terms
  );
  expect(candidates).toEqual([
    {
      word: "bash-trim",
      choices: ["`bash-trim` (a name)", "Bash-Trim (ordinary words)"],
      example: "…hook hides lines. Later bash-trim logs them, and bash-tri…",
      useCount: 2,
      isName: true,
    },
  ]);
});

test("a project folder name or a name in the terms is not offered again", () => {
  const notes = [
    note(
      "x",
      "The `bash-trim` hook and bash-trim. The `claude-kit` repo and claude-kit."
    ),
  ];
  expect(
    wordsOf(notes, ["claude-kit"]).map((line) => line.split(":")[0])
  ).toEqual(["bash-trim"]);
  expect(
    findTermCandidates(notes, mergeTitleTerms(["bash-trim"]), ["claude-kit"])
  ).toEqual([]);
  expect(
    findTermCandidates(notes, mergeTitleTerms(["Bash-Trim"]), ["claude-kit"])
  ).toEqual([]);
});
