import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGitPort } from "../../src/adapters/git";
import { loadChangeTree } from "../../src/core/change-tree-service";
import { buildChangeTreeRepo, git } from "../fixtures/change-tree";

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
      "feature/docs",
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
