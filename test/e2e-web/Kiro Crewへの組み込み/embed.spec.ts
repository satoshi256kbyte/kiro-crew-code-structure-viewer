/* eslint-disable @typescript-eslint/no-unsafe-member-access -- テストで、JSON の応答を、ゆるく読むため */
// docs/機能-Kiro Crewへの組み込み.md のシナリオ。名前は、シナリオの id と同じにする。
// 対象は、test/fixtures/worktrees.ts が `git worktree add` で作る、小さなリポジトリと作業ツリー。
// 枠は、test 用のホスト(host.ts)。本物の MCP サーバーの束を、標準入出力で起動する。
import { expect, test, type FrameLocator, type Locator } from "@playwright/test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildWorktreeFixture,
  hideMainRepo,
  pointElsewhere,
  type WorktreeFixture,
} from "../../fixtures/worktrees.ts";
import { mount, snapshot, startMcp, type McpProcess } from "./host.ts";

let dir: string;
let elsewhere: string;
let fx: WorktreeFixture;
let count = 0;
const processes: McpProcess[] = [];

test.beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "rsv-embed-"));
  elsewhere = mkdtempSync(join(tmpdir(), "rsv-embed-cwd-"));
  fx = buildWorktreeFixture(join(dir, "w"));
});
test.afterAll(async () => {
  await Promise.all(processes.map((p) => p.stop()));
  rmSync(dir, { recursive: true, force: true });
  rmSync(elsewhere, { recursive: true, force: true });
});

/** 壊す(動かす、書き換える)シナリオだけが使う、自分用の作業ツリーの一式。 */
const fresh = (): WorktreeFixture => buildWorktreeFixture(join(dir, `fresh${String(count++)}`));
const start = async (root: string, cwd = elsewhere): Promise<McpProcess> => {
  const mcp = await startMcp({ SABUN_MIRU_ALLOWED_ROOTS: root }, cwd);
  processes.push(mcp);
  return mcp;
};

const row = (app: FrameLocator, path: string): Locator => app.locator(`[data-path="${path}"]`);

test("Kiro Crewへの組み込み/開く", async ({ page }) => {
  const m = await mount(page, await start(fx.root), { repoPath: fx.main });
  await expect(m.app.getByRole("combobox", { name: "ブランチ" })).toHaveValue("feature/tree");
  await expect(m.app.getByText("基準ブランチ: main")).toBeVisible();
  await expect(m.app.getByText("変更したファイル: 6")).toBeVisible();
  await expect(row(m.app, "src/app.ts")).toBeVisible();
  expect(m.result._meta.ui.resourceUri).toBe("ui://sabun-miru/app");
});

test("Kiro Crewへの組み込み/作業フォルダーを開く", async ({ page }) => {
  // サーバーを起動したフォルダー(作業フォルダー)が作業ツリー。repoPath は渡さない
  const mcp = await startMcp({}, fx.docs);
  processes.push(mcp);
  const m = await mount(page, mcp, {});
  await expect(m.app.getByRole("combobox", { name: "ブランチ" })).toHaveValue("feature/docs");
  await expect(row(m.app, "docs/guide.md")).toBeVisible();
});

test("Kiro Crewへの組み込み/ブランチを指す", async ({ page }) => {
  const m = await mount(page, await start(fx.root), { repoPath: fx.main, ref: "feature/docs" });
  await expect(m.app.getByRole("combobox", { name: "ブランチ" })).toHaveValue("feature/docs");
  await expect(row(m.app, "docs/guide.md")).toBeVisible();
  await expect(row(m.app, "src/app.ts")).toHaveCount(0);
});

test("Kiro Crewへの組み込み/リポジトリの中のフォルダー", async ({ page }) => {
  const m = await mount(page, await start(fx.root), { repoPath: join(fx.main, "src") });
  await expect(m.app.getByRole("combobox", { name: "ブランチ" })).toHaveValue("feature/tree");
  await expect(row(m.app, "src/app.ts")).toBeVisible();
});

test("Kiro Crewへの組み込み/作業ツリーを開く", async ({ page }) => {
  const m = await mount(page, await start(fx.root), { repoPath: fx.metrics });
  // 編集中のブランチは、その作業ツリーの HEAD(元のフォルダーの feature/tree ではない)
  await expect(m.app.getByRole("combobox", { name: "ブランチ" })).toHaveValue("feature/metrics");
  await expect(row(m.app, "lib/calc.py")).toBeVisible();
  expect(m.result.structuredContent).toMatchObject({ kind: "linked", ref: "feature/metrics" });
});

test("Kiro Crewへの組み込み/ブランチが決まっていない作業ツリー", async ({ page }) => {
  const m = await mount(page, await start(fx.root), { repoPath: fx.detached });
  await expect(
    m.app.getByText(`ブランチではなく、コミット ${fx.detachedSha} を見ています`),
  ).toBeVisible();
  // 変更ツリーの初期表示は、基準ブランチ
  await expect(m.app.getByRole("combobox", { name: "ブランチ" })).toHaveValue("main");
  const list = m.app.getByRole("region", { name: "作業ツリー" });
  await expect(list.getByText(`コミット ${fx.detachedSha}`)).toBeVisible();
});

test("Kiro Crewへの組み込み/作業ツリーの一覧", async ({ page }) => {
  const m = await mount(page, await start(fx.root), { repoPath: fx.docs });
  const list = m.app.getByRole("region", { name: "作業ツリー" });
  // リポジトリ(元のフォルダーの名前)ごとにまとまり、作業ツリーに、ブランチが付く
  await expect(list.getByRole("heading", { name: "main" })).toBeVisible();
  const item = (name: string) => list.getByRole("listitem").filter({ hasText: name });
  await expect(item("wt-docs")).toContainText("feature/docs");
  await expect(item("wt-metrics")).toContainText("feature/metrics");
  await expect(item("wt-detached")).toContainText(`コミット ${fx.detachedSha}`);
  await expect(item("wt-docs")).toHaveAttribute("aria-current", "true");
  // 選ぶと、その作業ツリーに切り替わる
  await list.getByRole("button", { name: "wt-metrics" }).click();
  await expect(m.app.getByRole("combobox", { name: "ブランチ" })).toHaveValue("feature/metrics");
  await expect(item("wt-metrics")).toHaveAttribute("aria-current", "true");
  await expect(m.app.locator('[data-path="lib/calc.py"]')).toBeVisible();
});

test("Kiro Crewへの組み込み/作業ツリーの指標", async ({ page }) => {
  // 元のフォルダーは feature/tree を開いている。feature/metrics は、別の作業ツリーで開かれている
  const m = await mount(page, await start(fx.root), { repoPath: fx.main, ref: "feature/metrics" });
  const badge = m.app.locator(
    '.row[data-path="lib/calc.py"] button.metric-badge[data-metric="coverage"]',
  );
  // その作業ツリーの、作業中のレポート(95%)。コミットされたレポートは 85%
  await expect(badge).toHaveText("カバレッジ 95% (+35pt)");
  // その作業ツリーが範囲の外なら、コミットされたレポート
  const narrow = await start(fx.main);
  const other = await page.context().newPage();
  const n = await mount(other, narrow, { repoPath: fx.main, ref: "feature/metrics" });
  await expect(
    n.app.locator('.row[data-path="lib/calc.py"] button.metric-badge[data-metric="coverage"]'),
  ).toHaveText("カバレッジ 85% (+25pt)");
});

test("Kiro Crewへの組み込み/範囲の外を断る", async ({ page }) => {
  const m = await mount(page, await start(fx.main), { repoPath: fx.metrics });
  await expect(m.app.getByRole("alert")).toContainText("登録のときに決めた範囲の外です");
  await expect(m.app.getByRole("combobox", { name: "ブランチ" })).toHaveCount(0);
});

test("Kiro Crewへの組み込み/別のリポジトリを指す作業ツリーを断る", async ({ page }) => {
  const own = fresh();
  const forged = pointElsewhere(own, own.main);
  const m = await mount(page, await start(own.root), { repoPath: forged });
  await expect(m.app.getByRole("alert")).toContainText("互いに指し合っていません");
});

test("Kiro Crewへの組み込み/元のリポジトリが見えない", async ({ page }) => {
  const own = fresh();
  hideMainRepo(own);
  const m = await mount(page, await start(own.root), { repoPath: own.docs });
  await expect(m.app.getByRole("alert")).toContainText("元のリポジトリが、見えません");
  await expect(m.app.getByRole("alert")).toContainText("同じ場所で見えるようにしてください");
});

test("Kiro Crewへの組み込み/リポジトリでない", async ({ page }) => {
  const m = await mount(page, await start(fx.root), { repoPath: fx.root });
  await expect(m.app.getByRole("alert")).toHaveText("Git のリポジトリではありません。");
});

test("Kiro Crewへの組み込み/枠の中で動く", async ({ page }) => {
  const m = await mount(page, await start(fx.root), { repoPath: fx.main });
  await expect(m.app.getByRole("combobox", { name: "ブランチ" })).toHaveValue("feature/tree");
  // 枠は、`null` のオリジンで、ストレージを使えない
  const frame = page.frames().find((f) => f !== page.mainFrame());
  expect(await frame?.evaluate(() => window.origin)).toBe("null");
  // ブランチを変える
  await m.app.getByRole("combobox", { name: "ブランチ" }).selectOption("feature/docs");
  await expect(row(m.app, "docs/guide.md")).toBeVisible();
  // ファイルを開いて、差分を見る
  await row(m.app, "docs/guide.md").getByRole("button", { name: "guide.md", exact: true }).click();
  const panel = m.app.getByRole("region", { name: "ファイルの中身" });
  await expect(panel.getByRole("heading", { name: "docs/guide.md" })).toBeVisible();
  await expect(panel.locator('.line[data-kind="added"]').first()).toBeVisible();
  // 外へつながない。大きさを、ホストに知らせる
  expect(m.external).toEqual([]);
  expect(await m.sizes()).toBeGreaterThan(0);
});

test("Kiro Crewへの組み込み/書き換えない", async ({ page }) => {
  const own = fresh();
  const before = snapshot(own.root);
  const mcp = await start(own.root);
  const m = await mount(page, mcp, { repoPath: own.metrics });
  await expect(row(m.app, "lib/calc.py")).toBeVisible();
  await row(m.app, "lib/calc.py").getByRole("button", { name: "calc.py", exact: true }).click();
  await expect(m.app.getByRole("region", { name: "ファイルの中身" })).toBeVisible();
  await m.app.getByRole("combobox", { name: "ブランチ" }).selectOption("feature/classes");
  await expect(m.app.getByRole("region", { name: "クラス図" })).toBeVisible();
  await m.app
    .getByRole("region", { name: "作業ツリー" })
    .getByRole("button", { name: "wt-docs" })
    .click();
  await expect(m.app.getByRole("combobox", { name: "ブランチ" })).toHaveValue("feature/docs");
  expect(snapshot(own.root)).toEqual(before);
  expect(mcp.stderr()).toBe("");
});
