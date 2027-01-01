import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRepoLayoutPort } from "../../src/adapters/repo-layout";
import { realRoots, resolveRepo } from "../../src/core/repo-resolver";
import {
  buildWorktrees,
  checkedOutAt,
  listWorktrees,
  problemWorktrees,
} from "../../src/core/worktrees";
import { git } from "../fixtures/change-tree";
import { buildWorktreeFixture, type WorktreeFixture } from "../fixtures/worktrees";

let dir: string;
let fx: WorktreeFixture;
const layout = createRepoLayoutPort();

let count = 0;
/** 壊す(消す、足す)テストだけが使う、自分用の作業ツリーの一式。 */
const fresh = (): WorktreeFixture => buildWorktreeFixture(join(dir, `fresh${String(count++)}`));

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "rsv-worktrees-"));
  fx = buildWorktreeFixture(join(dir, "w"));
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const open = async (path: string, ...roots: string[]) => {
  const allowed = await realRoots(layout, roots);
  const r = await resolveRepo(layout, path, allowed);
  if (!r.ok) throw new Error(r.error);
  return { location: r.value, allowed };
};

describe("listWorktrees", () => {
  it("元のリポジトリが先、残りは名前の順。ブランチと切り離しが付く", async () => {
    const { location, allowed } = await open(fx.docs, fx.root);
    const group = await listWorktrees(layout, location.commonDir, allowed);
    expect(group.name).toBe("main");
    expect(group.worktrees.map((w) => [w.name, w.main, w.ref, w.detached, w.selectable])).toEqual([
      ["main", true, "feature/tree", null, true],
      ["wt-detached", false, null, fx.detachedSha, true],
      ["wt-docs", false, "feature/docs", null, true],
      ["wt-metrics", false, "feature/metrics", null, true],
    ]);
  });

  it("範囲の外の作業ツリーは、名前とブランチを出すが、選べない", async () => {
    const { location, allowed } = await open(fx.docs, fx.docs);
    const group = await listWorktrees(layout, location.commonDir, allowed);
    expect(group.worktrees.map((w) => [w.name, w.selectable])).toEqual([
      ["main", false],
      ["wt-detached", false],
      ["wt-docs", true],
      ["wt-metrics", false],
    ]);
  });

  it("フォルダーが消えた作業ツリーは、選べない", async () => {
    const own = fresh();
    const { location, allowed } = await open(own.docs, own.root);
    rmSync(own.metrics, { recursive: true });
    const group = await listWorktrees(layout, location.commonDir, allowed);
    expect(group.worktrees.find((w) => w.name === "wt-metrics")).toMatchObject({
      ref: "feature/metrics",
      selectable: false,
    });
  });

  it("作業ツリーがないリポジトリは、元の 1 つだけ", async () => {
    const solo = join(dir, "solo");
    git(dir, "init", "-q", solo);
    git(solo, "commit", "-q", "--allow-empty", "-m", "x");
    const { location, allowed } = await open(solo, dir);
    const group = await listWorktrees(layout, location.commonDir, allowed);
    expect(group.worktrees).toHaveLength(1);
    expect(group.worktrees[0]).toMatchObject({ main: true, selectable: true });
  });

  it("bare のリポジトリには、メインの作業ツリーがない", async () => {
    const own = fresh();
    const bare = join(dir, "bare.git");
    git(dir, "clone", "-q", "--bare", own.main, bare);
    git(bare, "worktree", "add", "-q", join(dir, "from-bare"), "feature/docs");
    const allowed = await realRoots(layout, [dir]);
    const group = await listWorktrees(layout, bare, allowed);
    expect(group.name).toBe(dir.split("/").pop());
    expect(group.worktrees.map((w) => [w.name, w.main])).toEqual([["from-bare", false]]);
  });
});

describe("buildWorktrees", () => {
  it("開いた場所と、グループ。範囲の中のほかのリポジトリも、別のグループになる", async () => {
    const own = fresh();
    const other = join(own.root, "other");
    git(own.root, "init", "-q", other);
    git(other, "commit", "-q", "--allow-empty", "-m", "x");
    const { location, allowed } = await open(own.metrics, own.root);
    const res = await buildWorktrees(layout, location, allowed);
    expect(res.problem).toBeNull();
    expect(res.current).toMatchObject({
      repo: "main",
      name: "wt-metrics",
      kind: "linked",
      ref: "feature/metrics",
      detached: null,
    });
    expect(res.repos.map((g) => g.name)).toEqual(["main", "other"]);
  });

  it("切り離した作業ツリーは、detached に短いコミットの名前を入れる", async () => {
    const { location, allowed } = await open(fx.detached, fx.root);
    const res = await buildWorktrees(layout, location, allowed);
    expect(res.current).toMatchObject({ ref: null, detached: fx.detachedSha });
  });

  it("同じリポジトリの作業ツリーを、範囲に並べても、グループは 1 つ", async () => {
    const { location, allowed } = await open(fx.docs, fx.docs, fx.metrics, fx.main);
    const res = await buildWorktrees(layout, location, allowed);
    expect(res.repos.map((g) => g.name)).toEqual(["main"]);
  });
});

describe("problemWorktrees", () => {
  it("理由だけを返す", () => {
    expect(problemWorktrees("pointer-not-visible")).toEqual({
      current: null,
      repos: [],
      problem: "pointer-not-visible",
    });
  });
});

describe("checkedOutAt", () => {
  it("ブランチを開いている、選べる作業ツリー。preferがあれば、先に選ぶ", async () => {
    const { location, allowed } = await open(fx.docs, fx.root);
    const group = await listWorktrees(layout, location.commonDir, allowed);
    expect(checkedOutAt(group, "feature/metrics", location.root)?.endsWith("wt-metrics")).toBe(
      true,
    );
    expect(checkedOutAt(group, "feature/docs", "/nowhere")?.endsWith("wt-docs")).toBe(true);
    expect(checkedOutAt(group, "feature/same", location.root)).toBeNull();
  });
  it("選べない作業ツリーは、選ばない", async () => {
    const { location, allowed } = await open(fx.docs, fx.docs);
    const group = await listWorktrees(layout, location.commonDir, allowed);
    expect(checkedOutAt(group, "feature/metrics", location.root)).toBeNull();
  });
  it("prefer が、同じブランチの複数の作業ツリーの 1 つなら、それを選ぶ", () => {
    const group = {
      name: "r",
      worktrees: [
        { id: "/a", name: "a", main: true, ref: "x", detached: null, selectable: true },
        { id: "/b", name: "b", main: false, ref: "x", detached: null, selectable: true },
      ],
    };
    expect(checkedOutAt(group, "x", "/b")).toBe("/b");
    expect(checkedOutAt(group, "x", "/zz")).toBe("/a");
  });
});
