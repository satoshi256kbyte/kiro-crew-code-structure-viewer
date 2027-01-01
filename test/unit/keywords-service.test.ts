import { describe, expect, it } from "vitest";
import type { GitPort } from "../../src/core/ports";
import { loadKeywords, MAX_FILES, MAX_SOURCE } from "../../src/core/keywords-service";

interface Setup {
  changes: { status: "A" | "M" | "D"; path: string; binary?: boolean }[];
  branch?: Record<string, string>;
  base?: Record<string, string>;
  branches?: string[];
}

function setup(s: Setup): { git: GitPort; reads: string[] } {
  const reads: string[] = [];
  const git: GitPort = {
    listBranches: () => Promise.resolve(s.branches ?? ["feature/x", "main"]),
    currentBranch: () => Promise.resolve("feature/x"),
    originHead: () => Promise.resolve(null),
    diff: () =>
      Promise.resolve({
        nameStatus: s.changes.flatMap((c) => [c.status, c.path]).join("\0") + "\0",
        numstat:
          s.changes
            .map((c) => (c.binary === true ? `-\t-\t${c.path}` : `1\t1\t${c.path}`))
            .join("\0") + "\0",
      }),
    fileDiff: () => Promise.resolve(""),
    readBranchFile(branch, path) {
      reads.push(`branch:${branch}:${path}`);
      return Promise.resolve(s.branch?.[path] ?? null);
    },
    readBaseFile(base, branch, path) {
      reads.push(`base:${base}:${branch}:${path}`);
      return Promise.resolve(s.base?.[path] ?? null);
    },
    findClassFiles: () => Promise.resolve([]),
  };
  return { git, reads };
}

const load = async (s: Setup, ref?: string) => {
  const { git, reads } = setup(s);
  const r = await loadKeywords(git, ref);
  if (!r.ok) throw new Error(r.error);
  return { value: r.value, reads };
};

const AWS_ID = ["AKIA", "ABCDEFGHIJKLMNOP"].join("");

describe("loadKeywords", () => {
  it("基準と選んだブランチの数を、ファイルごとと、合計で返す", async () => {
    const { value } = await load({
      changes: [
        { status: "M", path: "lib/a.py" },
        { status: "M", path: "src/b.ts" },
      ],
      branch: {
        "lib/a.py": "import subprocess\nsubprocess.run(x)\nsubprocess.call(y)\neval(z)\n",
        "src/b.ts": "eval(a);\ntry {} catch {}\n",
      },
      base: { "lib/a.py": "import subprocess\nsubprocess.run(x)\n", "src/b.ts": "eval(a);\n" },
    });
    expect(value.branch).toBe("feature/x");
    expect(value.base).toBe("main");
    expect(value.files).toEqual([
      {
        path: "lib/a.py",
        language: "python",
        keywords: [
          { keyword: "eval", category: "dynamic-exec", head: 1, base: 0 },
          { keyword: "subprocess", category: "os-command", head: 3, base: 2 },
        ],
      },
      {
        path: "src/b.ts",
        language: "typescript",
        keywords: [
          { keyword: "eval", category: "dynamic-exec", head: 1, base: 1 },
          { keyword: "catch {}", category: "exception", head: 1, base: 0 },
          { keyword: "catch", category: "exception", head: 1, base: 0 },
        ],
      },
    ]);
    expect(value.summary).toEqual([
      { keyword: "eval", category: "dynamic-exec", head: 2, base: 1 },
      { keyword: "subprocess", category: "os-command", head: 3, base: 2 },
      { keyword: "catch {}", category: "exception", head: 1, base: 0 },
      { keyword: "catch", category: "exception", head: 1, base: 0 },
    ]);
    expect(value.notes).toEqual({ truncated: false, unreadableFiles: 0 });
  });

  it("追加したファイルの基準は 0。基準のファイルは読まない", async () => {
    const { value, reads } = await load({
      changes: [{ status: "A", path: "a.py" }],
      branch: { "a.py": "eval(x)\n" },
    });
    expect(value.files[0]?.keywords).toEqual([
      { keyword: "eval", category: "dynamic-exec", head: 1, base: 0 },
    ]);
    expect(reads.some((r) => r.startsWith("base:"))).toBe(false);
  });

  it("削除したファイルの選んだブランチの数は 0。先頭のファイルは読まない", async () => {
    const { value, reads } = await load({
      changes: [{ status: "D", path: "a.py" }],
      base: { "a.py": "eval(x)\neval(y)\n" },
    });
    expect(value.files).toEqual([
      {
        path: "a.py",
        language: "python",
        keywords: [{ keyword: "eval", category: "dynamic-exec", head: 0, base: 2 }],
      },
    ]);
    expect(reads.some((r) => r.startsWith("branch:"))).toBe(false);
  });

  it("当たりのないファイルは、含めない。両方が 0 のキーワードも含めない", async () => {
    const { value } = await load({
      changes: [{ status: "M", path: "a.py" }],
      branch: { "a.py": "print(1)\n" },
      base: { "a.py": "print(2)\n" },
    });
    expect(value.files).toEqual([]);
    expect(value.summary).toEqual([]);
  });

  it("対応しない言語、文字でないファイル、鍵や認証情報のファイルは、読まない", async () => {
    const { value, reads } = await load({
      changes: [
        { status: "M", path: "a.go" },
        { status: "M", path: "b.py", binary: true },
        { status: "M", path: "config/id_rsa.py" },
        { status: "M", path: "server.key" },
        { status: "M", path: ".env" },
      ],
      branch: { "a.go": "eval(x)", "b.py": "eval(x)", "config/id_rsa.py": "eval(x)" },
    });
    expect(value.files).toEqual([]);
    expect(reads).toEqual([]);
    expect(value.notes.unreadableFiles).toBe(0);
  });

  it("1 MB を超えるファイルと、読めないファイルは、数えず、数を返す", async () => {
    const { value } = await load({
      changes: [
        { status: "M", path: "big.py" },
        { status: "M", path: "gone.py" },
        { status: "M", path: "ok.py" },
        { status: "M", path: "bigbase.py" },
      ],
      branch: {
        "big.py": `${"#".repeat(MAX_SOURCE)}eval(x)`,
        "ok.py": "eval(x)",
        "bigbase.py": "eval(x)",
      },
      base: {
        "big.py": "eval(x)",
        "gone.py": "eval(x)",
        "ok.py": "",
        "bigbase.py": "#".repeat(MAX_SOURCE + 1),
      },
    });
    expect(value.files.map((f) => f.path)).toEqual(["ok.py"]);
    expect(value.notes.unreadableFiles).toBe(3);
  });

  it("ちょうど 1 MB のファイルは、読む", async () => {
    const { value } = await load({
      changes: [{ status: "A", path: "a.py" }],
      branch: { "a.py": `${"#".repeat(MAX_SOURCE - 8)}eval(x)\n` },
    });
    expect(value.files).toHaveLength(1);
    expect(value.notes.unreadableFiles).toBe(0);
  });

  it("300 を超えるときは、パスの順の先頭の 300 だけを調べ、truncated にする", async () => {
    const paths = Array.from({ length: MAX_FILES + 5 }, (_, i) => `f${String(1000 + i)}.py`);
    const branch = Object.fromEntries(paths.map((p) => [p, "eval(x)"]));
    const { value, reads } = await load({
      changes: [...paths].reverse().map((path) => ({ status: "A" as const, path })),
      branch,
    });
    expect(value.files).toHaveLength(MAX_FILES);
    expect(value.files[0]?.path).toBe("f1000.py");
    expect(value.files.at(-1)?.path).toBe(`f${String(1000 + MAX_FILES - 1)}.py`);
    expect(value.notes.truncated).toBe(true);
    expect(reads).toHaveLength(MAX_FILES);
    expect(value.summary).toEqual([
      { keyword: "eval", category: "dynamic-exec", head: MAX_FILES, base: 0 },
    ]);
  });

  it("ちょうど 300 のときは、truncated にしない", async () => {
    const paths = Array.from({ length: MAX_FILES }, (_, i) => `f${String(i)}.py`);
    const { value } = await load({
      changes: paths.map((path) => ({ status: "A" as const, path })),
      branch: {},
    });
    expect(value.notes.truncated).toBe(false);
  });

  it("基準ブランチがないときは、空。ブランチがないときは、null", async () => {
    const noBase = await load({ changes: [], branches: ["feature/x"] });
    expect(noBase.value).toEqual({
      branch: "feature/x",
      base: null,
      files: [],
      summary: [],
      notes: { truncated: false, unreadableFiles: 0 },
    });
    const none = await load({ changes: [], branches: [] });
    expect(none.value.branch).toBeNull();
    expect(none.value.base).toBeNull();
  });

  it("手元にないブランチは、unknown-branch", async () => {
    const { git } = setup({ changes: [] });
    expect(await loadKeywords(git, "nope")).toEqual({ ok: false, error: "unknown-branch" });
  });

  it("応答に、当たった文字そのものを含めない", async () => {
    const { value } = await load({
      changes: [{ status: "A", path: "a.py" }],
      branch: { "a.py": `password = "hunter2-very-secret"\nkey = "${AWS_ID}"\n` },
    });
    const text = JSON.stringify(value);
    expect(text).toContain("password =");
    expect(text).not.toContain("hunter2");
    expect(text).not.toContain(AWS_ID);
  });

  it("100 ファイルの変更を、3 秒以内に数える", async () => {
    const body = `${"x = 1  # plain line of code\n".repeat(2000)}subprocess.run(a)\n`;
    const paths = Array.from({ length: 100 }, (_, i) => `m${String(i)}.py`);
    const started = performance.now();
    const { value } = await load({
      changes: paths.map((path) => ({ status: "M" as const, path })),
      branch: Object.fromEntries(paths.map((p) => [p, body])),
      base: Object.fromEntries(paths.map((p) => [p, body.replace("subprocess", "x")])),
    });
    expect(performance.now() - started).toBeLessThan(3000);
    expect(value.summary).toEqual([
      { keyword: "subprocess", category: "os-command", head: 100, base: 0 },
    ]);
  });
});
