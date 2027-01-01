import { describe, expect, it } from "vitest";
import { loadChangeTree } from "../../src/core/change-tree-service";
import type { GitPort } from "../../src/core/ports";

function fakeGit(over: Partial<GitPort> = {}): GitPort & { calls: [string, string][] } {
  const calls: [string, string][] = [];
  return {
    calls,
    listBranches: () => Promise.resolve(["feature/x", "main"]),
    currentBranch: () => Promise.resolve("feature/x"),
    originHead: () => Promise.resolve(null),
    readBranchFile: () => Promise.resolve(null),
    readBaseFile: () => Promise.resolve(null),
    findClassFiles: () => Promise.resolve([]),
    findBaseClassFiles: () => Promise.resolve([]),
    fileDiff: () => Promise.resolve(""),
    diff: (base, branch) => {
      calls.push([base, branch]);
      return Promise.resolve({ nameStatus: "M\0a.txt\0", numstat: "2\t1\ta.txt\0" });
    },
    ...over,
  };
}

describe("loadChangeTree", () => {
  it("既定では、編集中のブランチと基準ブランチの差を返す", async () => {
    const git = fakeGit();
    const r = await loadChangeTree(git, "sample", undefined);
    expect(r).toMatchObject({
      ok: true,
      value: {
        repo: "sample",
        branches: ["feature/x", "main"],
        branch: "feature/x",
        base: "main",
        changes: { totals: { files: 1, additions: 2, deletions: 1 } },
      },
    });
    expect(git.calls).toEqual([["main", "feature/x"]]);
  });
  it("指定のブランチを使う", async () => {
    const git = fakeGit();
    const r = await loadChangeTree(git, "s", "main");
    expect(r).toMatchObject({ ok: true, value: { branch: "main", base: "main" } });
    expect(git.calls).toEqual([["main", "main"]]);
  });
  it("一覧にないブランチは、git に渡さず断る", async () => {
    const git = fakeGit();
    for (const name of ["nope", "--help", "../x", "refs/heads/main", "main "]) {
      expect(await loadChangeTree(git, "s", name)).toEqual({ ok: false, error: "unknown-branch" });
    }
    expect(git.calls).toEqual([]);
  });
  it("編集中のブランチが分からなければ、基準ブランチを出す", async () => {
    const r = await loadChangeTree(
      fakeGit({ currentBranch: () => Promise.resolve(null) }),
      "s",
      undefined,
    );
    expect(r).toMatchObject({ ok: true, value: { branch: "main" } });
  });
  it("編集中のブランチが一覧になければ、基準ブランチを出す", async () => {
    const r = await loadChangeTree(
      fakeGit({ currentBranch: () => Promise.resolve("gone") }),
      "s",
      undefined,
    );
    expect(r).toMatchObject({ ok: true, value: { branch: "main" } });
  });
  it("基準ブランチがなければ、一覧の先頭を選び、差は出さない", async () => {
    const git = fakeGit({
      listBranches: () => Promise.resolve(["a", "b"]),
      currentBranch: () => Promise.resolve(null),
    });
    expect(await loadChangeTree(git, "s", undefined)).toEqual({
      ok: true,
      value: { repo: "s", branches: ["a", "b"], branch: "a", base: null, changes: null },
    });
    expect(git.calls).toEqual([]);
  });
  it("origin/HEAD の指すブランチを、基準にする", async () => {
    const git = fakeGit({
      listBranches: () => Promise.resolve(["develop", "main", "f"]),
      originHead: () => Promise.resolve("develop"),
      currentBranch: () => Promise.resolve("f"),
    });
    const r = await loadChangeTree(git, "s", undefined);
    expect(r).toMatchObject({ ok: true, value: { base: "develop" } });
  });
  it("ブランチがなければ、すべて null", async () => {
    const git = fakeGit({ listBranches: () => Promise.resolve([]) });
    expect(await loadChangeTree(git, "s", undefined)).toEqual({
      ok: true,
      value: { repo: "s", branches: [], branch: null, base: null, changes: null },
    });
    expect(await loadChangeTree(git, "s", "x")).toEqual({ ok: false, error: "unknown-branch" });
  });
  it("差がなければ、合計 0 で、ノードなし", async () => {
    const git = fakeGit({ diff: () => Promise.resolve({ nameStatus: "", numstat: "" }) });
    const r = await loadChangeTree(git, "s", "main");
    expect(r).toMatchObject({
      ok: true,
      value: { changes: { totals: { files: 0, additions: 0, deletions: 0 }, nodes: [] } },
    });
  });
});
