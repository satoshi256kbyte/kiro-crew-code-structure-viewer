import { describe, expect, it } from "vitest";
import { loadFileDiff } from "../../src/core/file-diff-service";
import type { GitPort } from "../../src/core/ports";

const UNIFIED = "--- a/a.txt\n+++ b/a.txt\n@@ -1,2 +1,2 @@\n-a\n+A\n b\n";

function fakeGit(over: Partial<GitPort> = {}): GitPort & { diffCalls: string[][] } {
  const diffCalls: string[][] = [];
  return {
    diffCalls,
    listBranches: () => Promise.resolve(["feature/x", "main"]),
    currentBranch: () => Promise.resolve("feature/x"),
    originHead: () => Promise.resolve(null),
    readBranchFile: () => Promise.resolve(null),
    readBaseFile: () => Promise.resolve(null),
    findClassFiles: () => Promise.resolve([]),
    findBaseClassFiles: () => Promise.resolve([]),
    diff: () =>
      Promise.resolve({
        nameStatus: "M\0a.txt\0A\0img.png\0A\0.env\0D\0gone.txt\0M\0star*.txt\0",
        numstat:
          "1\t1\ta.txt\0-\t-\timg.png\0" +
          "2\t0\t.env\0" +
          "0\t1\tgone.txt\0" +
          "1\t1\tstar*.txt\0",
      }),
    fileDiff: (base, branch, path) => {
      diffCalls.push([base, branch, path]);
      return Promise.resolve(UNIFIED);
    },
    ...over,
  };
}

describe("loadFileDiff", () => {
  it("既定では、編集中のブランチと基準ブランチの差を、差分の出し方で返す", async () => {
    const git = fakeGit();
    const r = await loadFileDiff(git, undefined, "a.txt", undefined);
    expect(r).toEqual({
      ok: true,
      value: {
        path: "a.txt",
        status: "modified",
        reason: null,
        view: "diff",
        hunks: [
          {
            lines: [
              { kind: "removed", oldNo: 1, newNo: null, text: "a" },
              { kind: "added", oldNo: null, newNo: 1, text: "A" },
              { kind: "context", oldNo: 2, newNo: 2, text: "b" },
            ],
          },
        ],
        truncated: false,
      },
    });
    expect(git.diffCalls).toEqual([["main", "feature/x", "a.txt"]]);
  });
  it("view=file は、全行を 1 つのまとまりで返す。ref を使う", async () => {
    const git = fakeGit();
    const r = await loadFileDiff(git, "main", "a.txt", "file");
    expect(r).toMatchObject({ ok: true, value: { view: "file" } });
    expect(git.diffCalls).toEqual([["main", "main", "a.txt"]]);
  });
  it("削除したファイルの種別を返す", async () => {
    expect(await loadFileDiff(fakeGit(), undefined, "gone.txt", undefined)).toMatchObject({
      ok: true,
      value: { status: "deleted", reason: null },
    });
  });
  it("文字でないファイルは、git を呼ばず、理由だけを返す", async () => {
    const git = fakeGit();
    expect(await loadFileDiff(git, undefined, "img.png", undefined)).toEqual({
      ok: true,
      value: {
        path: "img.png",
        status: "added",
        reason: "binary",
        view: "diff",
        hunks: [],
        truncated: false,
      },
    });
    expect(git.diffCalls).toEqual([]);
  });
  it("秘密のファイルは、git を呼ばず、中身を返さない", async () => {
    const git = fakeGit();
    const r = await loadFileDiff(git, undefined, ".env", "file");
    expect(r).toMatchObject({ ok: true, value: { reason: "sensitive", hunks: [], view: "file" } });
    expect(git.diffCalls).toEqual([]);
  });
  it("変更ツリーにないパスは、git を呼ばず断る。`*` は、パターンとして読まない", async () => {
    const git = fakeGit();
    for (const p of ["b.txt", "*.txt", "a.tx", "src"]) {
      expect(await loadFileDiff(git, undefined, p, undefined)).toEqual({
        ok: false,
        error: "not-changed",
      });
    }
    expect(git.diffCalls).toEqual([]);
    expect(await loadFileDiff(git, undefined, "star*.txt", undefined)).toMatchObject({ ok: true });
  });
  it("形が正しくないパスは、ブランチを調べる前に断る", async () => {
    const git = fakeGit({ listBranches: () => Promise.reject(new Error("呼ばない")) });
    for (const p of [undefined, "", "/etc/passwd", "../x", "a/../a.txt", "a\0"]) {
      expect(await loadFileDiff(git, undefined, p, undefined)).toEqual({
        ok: false,
        error: "invalid-path",
      });
    }
    expect(git.diffCalls).toEqual([]);
  });
  it("view が diff、file 以外なら断る", async () => {
    for (const v of ["", "all", "DIFF"]) {
      expect(await loadFileDiff(fakeGit(), undefined, "a.txt", v)).toEqual({
        ok: false,
        error: "invalid-view",
      });
    }
  });
  it("一覧にないブランチは、git に渡さず断る", async () => {
    const git = fakeGit();
    for (const name of ["nope", "--help", "refs/heads/main"]) {
      expect(await loadFileDiff(git, name, "a.txt", undefined)).toEqual({
        ok: false,
        error: "unknown-branch",
      });
    }
    expect(git.diffCalls).toEqual([]);
  });
  it("基準ブランチやブランチがないときは、変更がない(not-changed)", async () => {
    for (const git of [
      fakeGit({ listBranches: () => Promise.resolve(["x"]) }),
      fakeGit({ listBranches: () => Promise.resolve([]) }),
    ]) {
      expect(await loadFileDiff(git, undefined, "a.txt", undefined)).toEqual({
        ok: false,
        error: "not-changed",
      });
    }
  });
  it("行の変更がなければ、まとまりは空で、理由もない", async () => {
    const git = fakeGit({ fileDiff: () => Promise.resolve("old mode 100644\nnew mode 100755\n") });
    expect(await loadFileDiff(git, undefined, "a.txt", undefined)).toMatchObject({
      ok: true,
      value: { reason: null, hunks: [], truncated: false },
    });
  });
});
