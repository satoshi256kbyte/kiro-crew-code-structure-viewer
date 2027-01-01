import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRepoLayoutPort } from "../../src/adapters/repo-layout";
import type { RepoLayoutPort } from "../../src/core/ports";
import { findRepoRoot, realRoots, resolveRepo } from "../../src/core/repo-resolver";
import {
  buildWorktreeFixture,
  hideMainRepo,
  pointElsewhere,
  type WorktreeFixture,
} from "../fixtures/worktrees";

let dir: string;
let fx: WorktreeFixture;
const layout = createRepoLayoutPort();

let count = 0;
/** 壊す(動かす、書き換える)テストだけが使う、自分用の作業ツリーの一式。 */
const fresh = (): WorktreeFixture => buildWorktreeFixture(join(dir, `fresh${String(count++)}`));

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "rsv-resolver-"));
  fx = buildWorktreeFixture(join(dir, "w"));
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** 読んだパスを記録する口。 */
function recording(): { port: RepoLayoutPort; reads: string[] } {
  const reads: string[] = [];
  return {
    reads,
    port: {
      ...layout,
      readSmall(path) {
        reads.push(path);
        return layout.readSmall(path);
      },
      listDirs(path) {
        reads.push(path);
        return layout.listDirs(path);
      },
    },
  };
}

const allowedFor = (...roots: string[]): Promise<string[]> => realRoots(layout, roots);

describe("resolveRepo", () => {
  it("ふつうのリポジトリ: .git がフォルダー、編集中のブランチは HEAD", async () => {
    const r = await resolveRepo(layout, fx.main, await allowedFor(fx.root));
    expect(r).toMatchObject({
      ok: true,
      value: { name: "main", kind: "plain", head: { ref: "feature/tree", sha: null } },
    });
  });

  it("作業ツリー: .git がファイル。編集中のブランチは、その作業ツリーの HEAD。名前は、元のフォルダーの名前", async () => {
    const r = await resolveRepo(layout, fx.docs, await allowedFor(fx.root));
    expect(r).toMatchObject({
      ok: true,
      value: { name: "main", kind: "linked", head: { ref: "feature/docs" } },
    });
    if (r.ok) {
      expect(r.value.root.endsWith("wt-docs")).toBe(true);
      expect(r.value.commonDir.endsWith("main/.git")).toBe(true);
    }
  });

  it("切り離した作業ツリーは、ref が null で、コミットを返す", async () => {
    const r = await resolveRepo(layout, fx.detached, await allowedFor(fx.root));
    expect(r.ok && r.value.head.ref).toBeNull();
    expect(r.ok && r.value.head.sha?.startsWith(fx.detachedSha)).toBe(true);
  });

  it("作業ツリーだけが範囲にあっても、元の .git を読める(元のフォルダーは、範囲の外でもよい)", async () => {
    const r = await resolveRepo(layout, fx.docs, await allowedFor(fx.docs));
    expect(r.ok).toBe(true);
  });

  it("リポジトリの中のフォルダーを渡すと、上のリポジトリを開く。範囲は、その中でよい", async () => {
    const r = await resolveRepo(layout, join(fx.docs, "src"), await allowedFor(fx.root));
    expect(r.ok && r.value.root.endsWith("wt-docs")).toBe(true);
  });

  it("範囲の外は、not-allowed。中身を 1 つも読まない", async () => {
    const rec = recording();
    const r = await resolveRepo(rec.port, fx.docs, await allowedFor(fx.main));
    expect(r).toEqual({ ok: false, error: "not-allowed" });
    expect(rec.reads).toEqual([]);
  });

  it("サブフォルダーだけが範囲で、リポジトリの根が範囲の外なら、not-allowed", async () => {
    const r = await resolveRepo(
      layout,
      join(fx.docs, "src"),
      await allowedFor(join(fx.docs, "src")),
    );
    expect(r).toEqual({ ok: false, error: "not-allowed" });
  });

  it("相対パス、空、NUL、ないパスは、not-found", async () => {
    const allowed = await allowedFor(fx.root);
    for (const input of ["", "a/b", "./x", `${fx.main}\0`, join(fx.root, "nothing")]) {
      expect(await resolveRepo(layout, input, allowed)).toEqual({ ok: false, error: "not-found" });
    }
  });

  it("リポジトリでないフォルダーは、not-a-repo", async () => {
    const plain = join(dir, "plain");
    mkdirSync(plain);
    expect(await resolveRepo(layout, plain, await allowedFor(dir))).toEqual({
      ok: false,
      error: "not-a-repo",
    });
  });

  it("HEAD が読めない .git は、not-a-repo", async () => {
    const broken = join(dir, "broken");
    mkdirSync(join(broken, ".git"), { recursive: true });
    expect(await resolveRepo(layout, broken, await allowedFor(dir))).toEqual({
      ok: false,
      error: "not-a-repo",
    });
  });

  it("元のリポジトリが見えない作業ツリーは、pointer-not-visible", async () => {
    const own = fresh();
    hideMainRepo(own);
    expect(await resolveRepo(layout, own.docs, await allowedFor(own.root))).toEqual({
      ok: false,
      error: "pointer-not-visible",
    });
  });

  it("別のリポジトリを指すように書き換えた .git は、pointer-invalid。指す先の中身を読まない", async () => {
    const own = fresh();
    const victim = join(dir, "victim");
    mkdirSync(join(victim, ".git"), { recursive: true });
    writeFileSync(join(victim, ".git", "HEAD"), "ref: refs/heads/secret\n");
    const forged = pointElsewhere(own, victim);
    const rec = recording();
    const r = await resolveRepo(rec.port, forged, await allowedFor(own.root));
    expect(r).toEqual({ ok: false, error: "pointer-invalid" });
    expect(rec.reads.some((p) => p.startsWith(join(victim, ".git", "HEAD")))).toBe(false);
  });

  it("ほかの作業ツリーの記録を指す .git は、指し返さないので、pointer-invalid", async () => {
    const own = fresh();
    const forged = pointElsewhere(own, own.main);
    writeFileSync(
      join(forged, ".git"),
      `gitdir: ${join(own.main, ".git", "worktrees", "wt-docs")}\n`,
    );
    expect(await resolveRepo(layout, forged, await allowedFor(own.root))).toEqual({
      ok: false,
      error: "pointer-invalid",
    });
  });

  it("gitdir の行が読めない .git ファイルは、pointer-invalid", async () => {
    const own = fresh();
    const forged = pointElsewhere(own, own.main);
    writeFileSync(join(forged, ".git"), "garbage\n");
    expect(await resolveRepo(layout, forged, await allowedFor(own.root))).toEqual({
      ok: false,
      error: "pointer-invalid",
    });
  });

  it("相対パスで書かれた gitdir も、根からの相対で読む", async () => {
    const own = fresh();
    const forged = pointElsewhere(own, own.main);
    writeFileSync(join(forged, ".git"), "gitdir: ../main/.git/worktrees/wt-docs\n");
    // 記録の gitdir は wt-docs を指すので、指し返さない
    expect(await resolveRepo(layout, forged, await allowedFor(own.root))).toEqual({
      ok: false,
      error: "pointer-invalid",
    });
    writeFileSync(join(forged, ".git"), "gitdir: ../wt-docs/../main/.git/worktrees/nothing\n");
    expect(await resolveRepo(layout, forged, await allowedFor(own.root))).toEqual({
      ok: false,
      error: "pointer-not-visible",
    });
  });
});

describe("findRepoRoot", () => {
  it(".git のあるフォルダーまで上る。なければ null", async () => {
    expect(await findRepoRoot(layout, join(fx.main, "src"))).toBe(await layout.realpath(fx.main));
    expect(await findRepoRoot(layout, "/")).toBeNull();
    expect(await findRepoRoot(layout, "relative")).toBeNull();
  });
});

describe("realRoots", () => {
  it("あるものだけを、実パスにする。相対パスは捨てる", async () => {
    expect(await realRoots(layout, [fx.root, "rel", join(dir, "none")])).toEqual([
      await layout.realpath(fx.root),
    ]);
  });
});
