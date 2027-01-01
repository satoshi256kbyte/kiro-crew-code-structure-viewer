import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGitPort } from "../../src/adapters/git";
import { loadChangeTree } from "../../src/core/change-tree-service";
import { loadFileDiff } from "../../src/core/file-diff-service";
import { loadClassDiagram } from "../../src/core/class-diagram-service";
import { createClassParser } from "../../src/adapters/class-parser";
import { buildChangeTreeRepo, git } from "../fixtures/change-tree";
import { buildWorktreeFixture } from "../fixtures/worktrees";

let root: string;
let repo: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "rsv-git-"));
  repo = join(root, "sample");
  buildChangeTreeRepo(repo);
});
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("createGitPort", () => {
  it("手元のブランチを、名前の順に返す", async () => {
    expect(await createGitPort(repo).listBranches()).toEqual([
      "feature/classes",
      "feature/coupling",
      "feature/diff",
      "feature/docs",
      "feature/keywords",
      "feature/keywords-case",
      "feature/methods",
      "feature/metrics",
      "feature/metrics-rest",
      "feature/metrics-rest-missing",
      "feature/nokeywords",
      "feature/same",
      "feature/tree",
      "main",
    ]);
  });
  it("HEAD が指すブランチを返す。特定のコミットを指すときは null", async () => {
    const port = createGitPort(repo);
    expect(await port.currentBranch()).toBe("feature/tree");
    const detached = join(root, "detached");
    buildChangeTreeRepo(detached);
    git(detached, "checkout", "-q", "--detach", "main");
    expect(await createGitPort(detached).currentBranch()).toBeNull();
  });
  it("origin/HEAD がなければ null。あれば、origin/ を外した名前", async () => {
    expect(await createGitPort(repo).originHead()).toBeNull();
    const clone = join(root, "clone");
    git(root, "clone", "-q", repo, clone);
    expect(await createGitPort(clone).originHead()).toBe("feature/tree");
  });
  it("分かれたところからの差を、NUL 区切りで返す(main 側の変更は入らない)", async () => {
    const { nameStatus, numstat } = await createGitPort(repo).diff("main", "feature/tree");
    expect(
      nameStatus
        .split("\0")
        .filter((_, i) => i % 2 === 1)
        .sort(),
    ).toEqual([
      ".env",
      "assets/logo.png",
      "docs/日本語 ファイル.md",
      "src/app.ts",
      "src/new.ts",
      "src/old.ts",
    ]);
    expect(numstat).toContain("-\t-\tassets/logo.png\0");
    expect(numstat).not.toContain("README.md");
  });
  it("同じ内容のブランチとの差は、空", async () => {
    expect(await createGitPort(repo).diff("main", "feature/same")).toEqual({
      nameStatus: "",
      numstat: "",
    });
  });
  it("git が失敗したら、中身を含まないエラーにする", async () => {
    await expect(createGitPort(repo).diff("main", "nope")).rejects.toThrow(/^git diff failed$/);
  });
  it("対象が git のリポジトリでなければ、失敗する", async () => {
    await expect(createGitPort(root).listBranches()).rejects.toThrow(/^git for-each-ref failed$/);
  });
  it("- で始まる名前のブランチも、オプションとして読まれない", async () => {
    const weird = join(root, "weird");
    buildChangeTreeRepo(weird);
    git(weird, "update-ref", "refs/heads/--stat", "feature/tree");
    const r = await loadChangeTree(createGitPort(weird), "weird", "--stat");
    expect(r).toMatchObject({
      ok: true,
      value: { branch: "--stat", changes: { totals: { files: 6 } } },
    });
  });
  it("変更ツリーの全体を、実際のリポジトリから組み立てる", async () => {
    const r = await loadChangeTree(createGitPort(repo), "sample", undefined);
    if (!r.ok) throw new Error("ok");
    expect(r.value).toMatchObject({
      branch: "feature/tree",
      base: "main",
      changes: { totals: { files: 6, additions: 7, deletions: 3 } },
    });
  });
});

describe("createGitPort の失敗", () => {
  it("git を起動できなければ、中身を含まないエラーにする", async () => {
    await expect(createGitPort(join(root, "not-exist")).listBranches()).rejects.toThrow(
      /^git for-each-ref failed$/,
    );
  });
});

describe("大きな変更", () => {
  it("1,000 ファイルの変更を、3 秒以内にツリーにする(SC-001)", async () => {
    const big = join(root, "big");
    buildChangeTreeRepo(big);
    git(big, "checkout", "-q", "-b", "feature/big", "main");
    for (let d = 0; d < 20; d++) {
      mkdirSync(join(big, "bulk", `d${String(d)}`), { recursive: true });
      for (let f = 0; f < 50; f++)
        writeFileSync(join(big, "bulk", `d${String(d)}`, `f${String(f)}.txt`), "x\ny\n");
    }
    git(big, "add", "-A");
    git(big, "commit", "-q", "-m", "bulk");
    const started = performance.now();
    const r = await loadChangeTree(createGitPort(big), "big", "feature/big");
    const elapsed = performance.now() - started;
    expect(r).toMatchObject({
      ok: true,
      value: { changes: { totals: { files: 1000, additions: 2000 } } },
    });
    expect(elapsed).toBeLessThan(3000);
  });
});

describe("fileDiff", () => {
  it("更新のファイルは、前後の行を含めて、全体に変更の印が付いた形で返す", async () => {
    const out = await createGitPort(repo).fileDiff("main", "feature/diff", "src/long.txt");
    expect(out).toContain("@@ -1,30 +1,31 @@");
    expect(out).toContain("-line 3\n+line 3 changed\n");
    expect(out).toContain(" line 15\n");
    expect(out).toContain("+line 28b\n");
  });
  it("分かれたところからの差を返す(main が進めた変更は入らない)", async () => {
    expect(await createGitPort(repo).fileDiff("main", "feature/tree", "README.md")).toBe("");
  });
  it("削除、追加のファイルも読める。日本語と空白のパスも読める", async () => {
    const port = createGitPort(repo);
    expect(await port.fileDiff("main", "feature/tree", "src/old.ts")).toContain("@@ -1,2 +0,0 @@");
    expect(await port.fileDiff("main", "feature/tree", "src/new.ts")).toContain("@@ -0,0 +1,4 @@");
    expect(await port.fileDiff("main", "feature/tree", "docs/日本語 ファイル.md")).toContain("+あ");
  });
  it("パスを、パターンとして読まない(`*` や `:(glob)` で、ほかのファイルを読まない)", async () => {
    const port = createGitPort(repo);
    expect(await port.fileDiff("main", "feature/tree", "src/*.ts")).toBe("");
    expect(await port.fileDiff("main", "feature/tree", ":(glob)**/*.ts")).toBe("");
  });
  it("- で始まる名前のファイルも、オプションとして読まれない", async () => {
    const weird = join(root, "weird-file");
    buildChangeTreeRepo(weird);
    writeFileSync(join(weird, "--stat"), "x\n");
    git(weird, "add", "-A");
    git(weird, "commit", "-q", "-m", "weird");
    expect(await createGitPort(weird).fileDiff("main", "feature/tree", "--stat")).toContain("+x\n");
  });
  it("git が失敗したら、中身を含まないエラーにする", async () => {
    await expect(createGitPort(repo).fileDiff("main", "nope", "a")).rejects.toThrow(
      /^git diff failed$/,
    );
  });
  it("実際のリポジトリから、差分とファイル全体を組み立てる", async () => {
    const port = createGitPort(repo);
    const diff = await loadFileDiff(port, "feature/diff", "src/long.txt", undefined);
    if (!diff.ok) throw new Error("ok");
    expect(diff.value.hunks.map((h) => h.lines.length)).toEqual([7, 6]);
    const whole = await loadFileDiff(port, "feature/diff", "src/long.txt", "file");
    if (!whole.ok) throw new Error("ok");
    expect(whole.value.hunks[0]?.lines).toHaveLength(32);
  });
  it("変更ツリーの外のパスは、実際のリポジトリでも断る(リポジトリの外を読まない)", async () => {
    const port = createGitPort(repo);
    for (const p of ["../x", "/etc/passwd", "README.md", "src/*"]) {
      expect(await loadFileDiff(port, "feature/tree", p, undefined)).toMatchObject({
        ok: false,
      });
    }
  });
  it("秘密と、文字でないファイルは、中身を返さない", async () => {
    const port = createGitPort(repo);
    expect(await loadFileDiff(port, undefined, ".env", "file")).toMatchObject({
      value: { reason: "sensitive", hunks: [] },
    });
    expect(await loadFileDiff(port, undefined, "assets/logo.png", undefined)).toMatchObject({
      value: { reason: "binary", hunks: [] },
    });
  });
  it("5,000 行のファイルを、1 秒以内に返す(SC-001)", async () => {
    const big = join(root, "big-file");
    buildChangeTreeRepo(big);
    git(big, "checkout", "-q", "-b", "feature/bigfile", "main");
    writeFileSync(
      join(big, "big.txt"),
      Array.from({ length: 5000 }, (_, i) => `line ${String(i)}\n`).join(""),
    );
    git(big, "add", "-A");
    git(big, "commit", "-q", "-m", "big");
    const started = performance.now();
    const r = await loadFileDiff(createGitPort(big), "feature/bigfile", "big.txt", "file");
    const elapsed = performance.now() - started;
    expect(r).toMatchObject({ ok: true, value: { truncated: false } });
    expect(elapsed).toBeLessThan(1000);
  });
});

describe("クラス図のための、ファイルの読み取り", () => {
  it("readBranchFile: ブランチの先頭のファイルの文字を返す。なければ null", async () => {
    const port = createGitPort(repo);
    expect(await port.readBranchFile("feature/tree", "src/app.ts")).toBe("a\nB\nc\nd\n");
    expect(await port.readBranchFile("feature/tree", "docs/日本語 ファイル.md")).toBe("あ\n");
    expect(await port.readBranchFile("feature/tree", "src/old.ts")).toBeNull();
    expect(await port.readBranchFile("nope", "src/app.ts")).toBeNull();
  });
  it("readBranchFile: パターンや、オプションとして読まない", async () => {
    const port = createGitPort(repo);
    expect(await port.readBranchFile("feature/tree", "src/*.ts")).toBeNull();
    expect(await port.readBranchFile("feature/tree", "--stat")).toBeNull();
  });
  it("readBaseFile: 分かれたところの中身を返す(main が進めた変更は入らない)", async () => {
    const port = createGitPort(repo);
    expect(await port.readBaseFile("main", "feature/tree", "README.md")).toBe("# sample\n");
    expect(await port.readBaseFile("main", "feature/tree", "src/old.ts")).toBe("x\ny\n");
    expect(await port.readBaseFile("main", "feature/tree", "src/new.ts")).toBeNull();
  });
  it("readBaseFile: 分かれたところがなければ null", async () => {
    expect(await createGitPort(repo).readBaseFile("main", "nope", "README.md")).toBeNull();
  });
  it("findClassFiles: class か interface の宣言のあるファイルを、パスで返す", async () => {
    const port = createGitPort(repo);
    expect((await port.findClassFiles("feature/classes", ["Animal", "Store"])).sort()).toEqual([
      "lib/animals.py",
      "src/store.ts",
    ]);
    expect(await port.findClassFiles("feature/classes", ["Legacy"])).toEqual([]);
  });
  it("findClassFiles: 名前の一部では当たらない。日本語と $ の名前も探せる", async () => {
    const port = createGitPort(repo);
    expect(await port.findClassFiles("feature/classes", ["Ord"])).toEqual([]);
    expect(await port.findClassFiles("feature/classes", ["注文$項目"])).toEqual(["src/symbols.ts"]);
  });
  it("findClassFiles: 名前がなければ、git を呼ばず空。正規表現の記号は、当たらない", async () => {
    const port = createGitPort(repo);
    expect(await port.findClassFiles("feature/classes", [])).toEqual([]);
    expect(await port.findClassFiles("feature/classes", ["Or.er"])).toEqual([]);
  });
  it("findBaseClassFiles: 基準から分かれたところで探す。ブランチにだけあるクラスは、当たらない", async () => {
    const port = createGitPort(repo);
    expect(await port.findBaseClassFiles("main", "feature/coupling", ["DepA", "Grow"])).toEqual([
      "src/cp/deps.ts",
      "src/cp/grow.ts",
    ]);
    expect(await port.findClassFiles("feature/coupling", ["Brand"])).toEqual(["src/cp/brand.ts"]);
    expect(await port.findBaseClassFiles("main", "feature/coupling", ["Brand"])).toEqual([]);
    expect(await port.findBaseClassFiles("main", "feature/coupling", ["Gone"])).toEqual([
      "lib/gone.py",
      "src/cp/gone.ts",
    ]);
  });
  it("findBaseClassFiles: 名前がなければ空。名前の一部と、正規表現の記号は当たらない。分かれたところがなければ空", async () => {
    const port = createGitPort(repo);
    expect(await port.findBaseClassFiles("main", "feature/coupling", [])).toEqual([]);
    expect(await port.findBaseClassFiles("main", "feature/coupling", ["Dep"])).toEqual([]);
    expect(await port.findBaseClassFiles("main", "feature/coupling", ["Dep."])).toEqual([]);
    expect(await port.findBaseClassFiles("main", "nope", ["DepA"])).toEqual([]);
  });
  it("findClassFiles: git が失敗したら、中身を含まないエラーにする", async () => {
    await expect(createGitPort(repo).findClassFiles("nope", ["A"])).rejects.toThrow(
      /^git grep failed$/,
    );
  });
});

describe("クラス図を、実際のリポジトリから組み立てる", () => {
  it("feature/methods の、更新したクラスのメソッドに、追加、更新、削除の印を付ける", async () => {
    const r = await loadClassDiagram(createGitPort(repo), createClassParser(), "feature/methods");
    if (!r.ok) throw new Error(r.error);
    const marks = (id: string): string[] =>
      (r.value.classes.find((c) => c.id === id)?.methods ?? []).map((m) => `${m.status}:${m.name}`);
    expect(marks("lib/shapes.py#Shape")).toEqual([
      "modified:perimeter",
      "added:new_name",
      "added:scale",
      "deleted:describe",
      "deleted:old_name",
      "unchanged:area",
      "unchanged:second",
      "unchanged:first",
    ]);
    expect(marks("lib/shapes.py#Fixed")).toEqual(["unchanged:keep"]);
    expect(marks("lib/shapes.py#Circle")).toEqual(["unchanged:radius"]);
    expect(marks("lib/gone.py#Gone")).toEqual(["unchanged:vanish"]);
    expect(marks("src/labels.ts#ラベル$")).toEqual([
      "added:新$名",
      "modified:変わる$値",
      "deleted:旧$名",
      "unchanged:保つ_値",
    ]);
    const big = r.value.classes.find((c) => c.id === "src/big.ts#Big");
    expect(big?.methods).toHaveLength(20);
    expect(marks("src/big.ts#Big").slice(0, 3)).toEqual([
      "modified:m21",
      "modified:m22",
      "unchanged:m01",
    ]);
    expect(big?.moreMethods).toBe(2);
    expect(JSON.stringify(r.value)).not.toContain("return");
  });
  it("feature/classes の、変更したクラスと、1 段の変更のないクラスと、関係を返す", async () => {
    const r = await loadClassDiagram(createGitPort(repo), createClassParser(), "feature/classes");
    if (!r.ok) throw new Error(r.error);
    const v = r.value;
    expect(v.classes.map((c) => [c.id, c.kind, c.status])).toEqual([
      ["lib/animals.py#Animal", "class", "unchanged"],
      ["lib/animals.py#Dog", "class", "modified"],
      ["lib/animals.py#Puppy", "class", "added"],
      ["lib/legacy.py#Legacy", "class", "deleted"],
      ["src/order.ts#Payable", "interface", "added"],
      ["src/order.ts#Order", "class", "added"],
      ["src/order.ts#Invoice", "class", "added"],
      ["src/symbols.ts#注文$項目", "class", "added"],
      ["src/store.ts#Store", "interface", "unchanged"],
    ]);
    expect(v.classes.find((c) => c.name === "Dog")?.methods).toEqual([
      { name: "fetch", status: "added" },
      { name: "bark", status: "unchanged" },
    ]);
    expect(v.relations).toEqual([
      { kind: "inherits", from: "lib/animals.py#Dog", to: "lib/animals.py#Animal" },
      { kind: "uses", from: "lib/animals.py#Dog", to: "lib/animals.py#Puppy" },
      { kind: "inherits", from: "lib/animals.py#Puppy", to: "lib/animals.py#Dog" },
      { kind: "inherits", from: "lib/legacy.py#Legacy", to: "lib/animals.py#Animal" },
      { kind: "inherits", from: "src/order.ts#Order", to: "src/order.ts#Payable" },
      { kind: "uses", from: "src/order.ts#Order", to: "src/store.ts#Store" },
      { kind: "inherits", from: "src/order.ts#Invoice", to: "src/order.ts#Order" },
    ]);
    expect(v.notes).toEqual({ unsupportedFiles: 1, unreadableFiles: 0, truncated: false });
    expect(JSON.stringify(v)).not.toContain("SECRET");
  });
  it("100 ファイルの変更を、3 秒以内に図にする(SC-001)", async () => {
    const big = join(root, "big-classes");
    buildChangeTreeRepo(big);
    git(big, "checkout", "-q", "-b", "feature/many", "main");
    mkdirSync(join(big, "many"));
    for (let i = 0; i < 100; i += 1) {
      const ext = i % 2 === 0 ? "py" : "ts";
      const body =
        ext === "py"
          ? `class C${String(i)}(C${String(i + 1)}):\n    def m(self): return Store()\n`
          : `export class C${String(i)} extends C${String(i + 1)} { m(): void {} }\n`;
      writeFileSync(join(big, "many", `c${String(i)}.${ext}`), body.repeat(20));
    }
    git(big, "add", "-A");
    git(big, "commit", "-q", "-m", "many");
    const started = performance.now();
    const r = await loadClassDiagram(createGitPort(big), createClassParser(), "feature/many");
    const elapsed = performance.now() - started;
    expect(r).toMatchObject({ ok: true, value: { notes: { truncated: true } } });
    expect(elapsed).toBeLessThan(3000);
  });
  it("100 ファイルの更新を、基準の結合度も含めて、3 秒以内に図にする(結合度の変化 SC-003)", async () => {
    const big = join(root, "big-base");
    buildChangeTreeRepo(big);
    const source = (i: number, extra: string): string =>
      i % 2 === 0
        ? `class C${String(i)}(C${String(i + 1)}):\n    def m(self): return Store()\n${extra}`
        : `export class C${String(i)} extends C${String(i + 1)} { m(): void {} ${extra} }\n`;
    const file = (i: number): string => `many/c${String(i)}.${i % 2 === 0 ? "py" : "ts"}`;
    git(big, "checkout", "-q", "main");
    mkdirSync(join(big, "many"));
    for (let i = 0; i < 100; i += 1) writeFileSync(join(big, file(i)), source(i, "").repeat(20));
    git(big, "add", "-A");
    git(big, "commit", "-q", "-m", "many base");
    git(big, "checkout", "-q", "-b", "feature/many-base");
    for (let i = 0; i < 100; i += 1) {
      const extra = i % 2 === 0 ? "    def n(self): return Store()\n" : "n(): void {}";
      writeFileSync(join(big, file(i)), source(i, extra).repeat(20));
    }
    git(big, "add", "-A");
    git(big, "commit", "-q", "-m", "many head");
    const started = performance.now();
    const r = await loadClassDiagram(createGitPort(big), createClassParser(), "feature/many-base");
    const elapsed = performance.now() - started;
    expect(r).toMatchObject({ ok: true, value: { notes: { truncated: true } } });
    if (r.ok) expect(r.value.classes.some((c) => c.baseCoupling !== null)).toBe(true);
    expect(elapsed).toBeLessThan(3000);
  });
});

describe("作業ツリーでも、読み取りのコマンドが動く", () => {
  it("編集中のブランチは、その作業ツリーの HEAD。切り離しは null。差分は、元のリポジトリと同じ", async () => {
    const dir = mkdtempSync(join(tmpdir(), "rsv-git-wt-"));
    try {
      const fx = buildWorktreeFixture(join(dir, "w"));
      const docs = createGitPort(fx.docs);
      expect(await docs.currentBranch()).toBe("feature/docs");
      expect(await createGitPort(fx.main).currentBranch()).toBe("feature/tree");
      expect(await createGitPort(fx.detached).currentBranch()).toBeNull();
      expect(await docs.listBranches()).toEqual(await createGitPort(fx.main).listBranches());
      expect(await docs.diff("main", "feature/docs")).toEqual(
        await createGitPort(fx.main).diff("main", "feature/docs"),
      );
      expect(await docs.readBranchFile("feature/docs", "docs/guide.md")).not.toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
