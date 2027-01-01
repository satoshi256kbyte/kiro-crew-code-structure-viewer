import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
      "feature/diff",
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
