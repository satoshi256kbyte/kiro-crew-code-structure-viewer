import { describe, expect, it } from "vitest";
import { loadClassDiagram } from "../../src/core/class-diagram-service";
import type { ClassParserPort, GitPort, ParsedClass } from "../../src/core/ports";

function cls(name: string, over: Partial<ParsedClass> = {}): ParsedClass {
  return { name, kind: "class", bases: [], uses: [], methods: [], digest: name, ...over };
}
/** ファイルの文字は、クラスの一覧の JSON。"BAD" は、読み取れない形。 */
const src = (...list: ParsedClass[]): string => JSON.stringify(list);

const fakeParser: ClassParserPort = {
  languageOf: (path) =>
    path.endsWith(".py") ? "python" : path.endsWith(".ts") ? "typescript" : null,
  parse(_path, source) {
    return Promise.resolve(source === "BAD" ? null : (JSON.parse(source) as ParsedClass[]));
  },
};

interface Files {
  branch?: Record<string, string>;
  base?: Record<string, string>;
}

function fakeGit(
  changes: { status: "A" | "M" | "D"; path: string; binary?: boolean }[],
  files: Files = {},
  over: Partial<GitPort> = {},
): GitPort & { reads: string[]; greps: string[][] } {
  const reads: string[] = [];
  const greps: string[][] = [];
  return {
    reads,
    greps,
    listBranches: () => Promise.resolve(["feature/x", "main"]),
    currentBranch: () => Promise.resolve("feature/x"),
    originHead: () => Promise.resolve(null),
    diff: () =>
      Promise.resolve({
        nameStatus: changes.flatMap((c) => [c.status, c.path]).join("\0") + "\0",
        numstat:
          changes
            .map((c) => (c.binary === true ? `-\t-\t${c.path}` : `1\t1\t${c.path}`))
            .join("\0") + "\0",
      }),
    fileDiff: () => Promise.resolve(""),
    readBranchFile(branch, path) {
      reads.push(`branch:${branch}:${path}`);
      return Promise.resolve(files.branch?.[path] ?? null);
    },
    readBaseFile(base, branch, path) {
      reads.push(`base:${base}:${branch}:${path}`);
      return Promise.resolve(files.base?.[path] ?? null);
    },
    findClassFiles(branch, names) {
      greps.push([branch, ...names]);
      return Promise.resolve([]);
    },
    findBaseClassFiles(base, branch, names) {
      greps.push([`base:${base}:${branch}`, ...names]);
      return Promise.resolve([]);
    },
    ...over,
  };
}

const load = async (git: GitPort, ref?: string) => {
  const r = await loadClassDiagram(git, fakeParser, ref);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe("loadClassDiagram", () => {
  it("追加、更新、削除のファイルのクラスを、状態つきで返す。前は基準から分かれたところ、後はブランチから読む", async () => {
    const git = fakeGit(
      [
        { status: "A", path: "new.py" },
        { status: "M", path: "mod.py" },
        { status: "D", path: "gone.py" },
      ],
      {
        branch: {
          "new.py": src(cls("New")),
          "mod.py": src(cls("Keep"), cls("Edit", { digest: "2" })),
        },
        base: {
          "mod.py": src(cls("Keep"), cls("Edit", { digest: "1" })),
          "gone.py": src(cls("Gone")),
        },
      },
    );
    const v = await load(git);
    expect(v.branch).toBe("feature/x");
    expect(v.base).toBe("main");
    expect(v.classes.map((c) => [c.id, c.status])).toEqual([
      ["new.py#New", "added"],
      ["mod.py#Keep", "unchanged"],
      ["mod.py#Edit", "modified"],
      ["gone.py#Gone", "deleted"],
    ]);
    expect(v.notes).toEqual({ unsupportedFiles: 0, unreadableFiles: 0, truncated: false });
    expect([...git.reads].sort()).toEqual([
      "base:main:feature/x:gone.py",
      "base:main:feature/x:mod.py",
      "branch:feature/x:mod.py",
      "branch:feature/x:new.py",
    ]);
  });
  it("更新のクラスは、基準から分かれたところのメソッドと突き合わせる。追加と削除のクラスは、印なし", async () => {
    const m = (name: string, digest = name): { name: string; digest: string } => ({ name, digest });
    const git = fakeGit(
      [
        { status: "M", path: "m.py" },
        { status: "A", path: "n.py" },
        { status: "D", path: "d.py" },
      ],
      {
        base: {
          "m.py": src(cls("M", { digest: "1", methods: [m("a"), m("b", "1"), m("c")] })),
          "d.py": src(cls("D", { methods: [m("x")] })),
        },
        branch: {
          "m.py": src(cls("M", { digest: "2", methods: [m("a"), m("b", "2"), m("e")] })),
          "n.py": src(cls("N", { methods: [m("y")] })),
        },
      },
    );
    const r = await loadClassDiagram(git, fakeParser, undefined);
    if (!r.ok) throw new Error(r.error);
    const marks = (name: string): string[] =>
      (r.value.classes.find((c) => c.name === name)?.methods ?? []).map(
        (x) => `${x.status}:${x.name}`,
      );
    expect(marks("M")).toEqual(["modified:b", "added:e", "deleted:c", "unchanged:a"]);
    expect(marks("N")).toEqual(["unchanged:y"]);
    expect(marks("D")).toEqual(["unchanged:x"]);
  });
  it("継承と利用の線を返す", async () => {
    const git = fakeGit([{ status: "A", path: "a.py" }], {
      branch: { "a.py": src(cls("P"), cls("C", { bases: ["P"], uses: ["P", "Q"] }), cls("Q")) },
    });
    const v = await load(git);
    expect(v.relations).toEqual([
      { kind: "inherits", from: "a.py#C", to: "a.py#P" },
      { kind: "uses", from: "a.py#C", to: "a.py#Q" },
    ]);
  });
  it("ref のブランチを読む", async () => {
    const git = fakeGit([{ status: "A", path: "a.py" }], { branch: { "a.py": src(cls("A")) } });
    const v = await load(git, "main");
    expect(v.branch).toBe("main");
    expect(git.reads).toEqual(["branch:main:a.py"]);
  });
  it("一覧にないブランチは、断る", async () => {
    const r = await loadClassDiagram(fakeGit([]), fakeParser, "nope");
    expect(r).toEqual({ ok: false, error: "unknown-branch" });
  });
  it("基準ブランチがないときは、空の図。ブランチがないときは、ブランチも null", async () => {
    const noBase = fakeGit([], {}, { listBranches: () => Promise.resolve(["feature/x"]) });
    expect(await load(noBase)).toEqual({
      branch: "feature/x",
      base: null,
      classes: [],
      relations: [],
      notes: { unsupportedFiles: 0, unreadableFiles: 0, truncated: false },
    });
    const noBranch = fakeGit([], {}, { listBranches: () => Promise.resolve([]) });
    expect(await load(noBranch)).toMatchObject({ branch: null, base: null, classes: [] });
  });
  it("秘密のファイルと、文字でないファイルは、読まず、数えない。対応していない言語は、数える", async () => {
    const git = fakeGit([
      { status: "A", path: ".env" },
      { status: "A", path: "id_rsa" },
      { status: "A", path: "pic.png", binary: true },
      { status: "A", path: "logo.py", binary: true },
      { status: "M", path: "main.go" },
      { status: "M", path: "docs/a.md" },
    ]);
    const v = await load(git);
    expect(v.notes).toEqual({ unsupportedFiles: 2, unreadableFiles: 0, truncated: false });
    expect(git.reads).toEqual([]);
  });
  it("読めないファイル(なし、1 MB 超、形が読み取れない)は、数える", async () => {
    const git = fakeGit(
      [
        { status: "A", path: "missing.py" },
        { status: "A", path: "big.py" },
        { status: "A", path: "bad.py" },
        { status: "M", path: "half.py" },
        { status: "A", path: "ok.py" },
      ],
      {
        branch: {
          "big.py": "x".repeat(1_000_001),
          "bad.py": "BAD",
          "half.py": src(cls("H")),
          "ok.py": src(cls("Ok")),
        },
        base: { "half.py": "BAD" },
      },
    );
    const v = await load(git);
    expect(v.notes.unreadableFiles).toBe(4);
    expect(v.classes.map((c) => c.id)).toEqual(["ok.py#Ok"]);
  });
  it("1 MB ちょうどは読む", async () => {
    const git = fakeGit([{ status: "A", path: "edge.py" }], {
      branch: { "edge.py": " ".repeat(1_000_000) },
    });
    const parser: ClassParserPort = {
      languageOf: () => "python",
      parse: () => Promise.resolve([cls("Edge")]),
    };
    const r = await loadClassDiagram(git, parser, undefined);
    expect(r.ok && r.value.classes.map((c) => c.name)).toEqual(["Edge"]);
  });
  it("300 を超えるファイルは、読まず、読めないファイルに数える", async () => {
    const changes = Array.from({ length: 305 }, (_, i) => ({
      status: "A" as const,
      path: `f${String(i)}.py`,
    }));
    const git = fakeGit(changes, {
      branch: Object.fromEntries(changes.map((c, i) => [c.path, src(cls(`C${String(i)}`))])),
    });
    const v = await load(git);
    expect(v.notes.unreadableFiles).toBe(5);
    expect(git.reads).toHaveLength(300);
  });
  it("図にない名前は、ブランチから探し、見つかった変更のないファイルのクラスを、外部として足す", async () => {
    const git = fakeGit(
      [{ status: "A", path: "a.py" }],
      {
        branch: {
          "a.py": src(cls("A", { bases: ["Base"], uses: ["Store", "lower"] })),
          "lib/store.py": src(cls("Store"), cls("Other", { uses: ["A"] })),
          "lib/base.ts": src(cls("Base", { kind: "interface" })),
        },
      },
      {
        findClassFiles: (branch, names) => {
          expect(branch).toBe("feature/x");
          expect(names).toEqual(["Base", "Store"]);
          return Promise.resolve(["a.py", ".env", "lib/store.py", "README.md", "lib/base.ts"]);
        },
      },
    );
    const v = await load(git);
    expect(v.classes.map((c) => [c.id, c.status, c.language, c.kind])).toEqual([
      ["a.py#A", "added", "python", "class"],
      ["lib/store.py#Store", "unchanged", "python", "class"],
      ["lib/base.ts#Base", "unchanged", "typescript", "interface"],
    ]);
    expect(v.relations).toEqual([
      { kind: "inherits", from: "a.py#A", to: "lib/base.ts#Base" },
      { kind: "uses", from: "a.py#A", to: "lib/store.py#Store" },
    ]);
    expect(git.reads).toEqual([
      "branch:feature/x:a.py",
      "branch:feature/x:lib/store.py",
      "branch:feature/x:lib/base.ts",
    ]);
  });
  it("探す名前がなければ、検索しない", async () => {
    const git = fakeGit([{ status: "A", path: "a.py" }], { branch: { "a.py": src(cls("A")) } });
    await load(git);
    expect(git.greps).toEqual([]);
  });
  it("変更のないファイルは、30 までしか読まない。読めない外部のファイルは、数えない", async () => {
    const paths = Array.from({ length: 35 }, (_, i) => `lib/m${String(i)}.py`);
    const git = fakeGit(
      [{ status: "A", path: "a.py" }],
      {
        branch: {
          "a.py": src(cls("A", { uses: ["Lib"] })),
          ...Object.fromEntries(paths.map((p) => [p, "BAD"])),
        },
      },
      { findClassFiles: () => Promise.resolve(paths) },
    );
    const v = await load(git);
    expect(git.reads.filter((r) => r.includes("lib/"))).toHaveLength(30);
    expect(v.notes.unreadableFiles).toBe(0);
  });
  it("外部のクラスは、探した名前のものだけ足す", async () => {
    const git = fakeGit(
      [{ status: "A", path: "a.py" }],
      {
        branch: {
          "a.py": src(cls("A", { uses: ["Lib"] })),
          "lib.py": src(cls("Lib"), cls("Unrelated")),
        },
      },
      { findClassFiles: () => Promise.resolve(["lib.py"]) },
    );
    expect((await load(git)).classes.map((c) => c.name)).toEqual(["A", "Lib"]);
  });
  it("クラスが 200 を超えたら、省いた旨を返す", async () => {
    const many = Array.from({ length: 201 }, (_, i) => cls(`C${String(i)}`));
    const git = fakeGit([{ status: "A", path: "a.py" }], { branch: { "a.py": src(...many) } });
    const v = await load(git);
    expect(v.classes).toHaveLength(200);
    expect(v.notes.truncated).toBe(true);
  });
  it("git が失敗したら、例外のまま投げる", async () => {
    const git = fakeGit([], {}, { listBranches: () => Promise.reject(new Error("boom")) });
    await expect(loadClassDiagram(git, fakeParser, undefined)).rejects.toThrow("boom");
  });
});

describe("loadClassDiagram の基準の結合度", () => {
  const coupling = (v: Awaited<ReturnType<typeof load>>, id: string): (number | null)[] => {
    const c = v.classes.find((x) => x.id === id);
    return [c?.coupling ?? null, c?.baseCoupling ?? null];
  };

  it("変更したファイルの基準の中身と、基準の外部のクラスから、基準の結合度を数える", async () => {
    const git = fakeGit(
      [
        { status: "M", path: "mod.py" },
        { status: "A", path: "new.py" },
        { status: "D", path: "gone.py" },
      ],
      {
        branch: {
          "mod.py": src(cls("A", { digest: "2", uses: ["B", "C"] })),
          "new.py": src(cls("N", { uses: ["B"] })),
          "ext.py": src(cls("B"), cls("C")),
        },
        base: {
          "mod.py": src(cls("A", { digest: "1", uses: ["B"] })),
          "gone.py": src(cls("G", { uses: ["B", "C"] })),
          "ext.py": src(cls("B")),
        },
      },
      {
        findClassFiles: () => Promise.resolve(["ext.py"]),
        findBaseClassFiles: (base, branch, names) => {
          expect([base, branch, names]).toEqual(["main", "feature/x", ["B", "C"]]);
          return Promise.resolve(["ext.py", "mod.py"]);
        },
      },
    );
    const v = await load(git);
    expect(coupling(v, "mod.py#A")).toEqual([2, 1]);
    expect(coupling(v, "new.py#N")).toEqual([1, null]);
    // 削除したクラスは、基準の中身で数えた値が coupling。差は出ない
    expect(coupling(v, "gone.py#G")).toEqual([2, null]);
    expect(coupling(v, "ext.py#B")).toEqual([null, null]);
  });
  it("基準の中身は、読み直さない。変更したファイルの基準の外部は、基準から読む", async () => {
    const git = fakeGit(
      [{ status: "M", path: "mod.py" }],
      {
        branch: { "mod.py": src(cls("A", { digest: "2", uses: ["B"] })) },
        base: { "mod.py": src(cls("A", { digest: "1", uses: ["B"] })), "ext.py": src(cls("B")) },
      },
      { findBaseClassFiles: () => Promise.resolve(["ext.py"]) },
    );
    const v = await load(git);
    expect(git.reads.filter((r) => r === "base:main:feature/x:mod.py")).toHaveLength(1);
    expect(git.reads).toContain("base:main:feature/x:ext.py");
    expect(coupling(v, "mod.py#A")).toEqual([0, 1]);
  });
  it("基準の外部のファイルは、30 までしか読まない。読めない外部は、数えない", async () => {
    const paths = Array.from({ length: 35 }, (_, i) => `lib/m${String(i)}.py`);
    const git = fakeGit(
      [{ status: "M", path: "a.py" }],
      {
        branch: { "a.py": src(cls("A", { digest: "2", uses: ["Lib"] })) },
        base: {
          "a.py": src(cls("A", { digest: "1", uses: ["Lib"] })),
          ...Object.fromEntries(paths.map((p) => [p, "BAD"])),
        },
      },
      { findBaseClassFiles: () => Promise.resolve(paths) },
    );
    const v = await load(git);
    expect(git.reads.filter((r) => r.startsWith("base:") && r.includes("lib/"))).toHaveLength(30);
    expect(v.notes.unreadableFiles).toBe(0);
    expect(coupling(v, "a.py#A")).toEqual([0, 0]);
  });
  it("基準の外部に、変更したファイルと、秘密と、対応しない言語のファイルは、足さない。探した名前のクラスだけ足す", async () => {
    const git = fakeGit(
      [{ status: "M", path: "a.py" }],
      {
        branch: { "a.py": src(cls("A", { digest: "2", uses: ["B", "C"] })) },
        base: {
          "a.py": src(cls("A", { digest: "1", uses: ["B", "C"] })),
          "ext.py": src(cls("B"), cls("Unrelated")),
          "lib.py": src(cls("C")),
        },
      },
      {
        findBaseClassFiles: () =>
          Promise.resolve(["a.py", ".env", "README.md", "ext.py", "lib.py"]),
      },
    );
    const v = await load(git);
    expect(git.reads.filter((r) => r.startsWith("base:"))).toEqual([
      "base:main:feature/x:a.py",
      "base:main:feature/x:ext.py",
      "base:main:feature/x:lib.py",
    ]);
    expect(coupling(v, "a.py#A")).toEqual([0, 2]);
  });
  it("基準に探す名前がなければ、基準の検索をしない。追加のファイルだけなら、基準は読まない", async () => {
    const git = fakeGit([{ status: "A", path: "a.py" }], { branch: { "a.py": src(cls("A")) } });
    await load(git);
    expect(git.greps).toEqual([]);
    expect(git.reads.some((r) => r.startsWith("base:"))).toBe(false);
  });
});
