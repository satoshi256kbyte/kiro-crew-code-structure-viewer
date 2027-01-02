// docs/機能-Kiro Crewへの組み込み.md の、App(右パネルのタブ)のシナリオ。名前は、シナリオの id と同じにする。
// 対象は、test/fixtures/worktrees.ts が `git worktree add` で作る、小さなリポジトリと作業ツリー。
// 画面は、dist-app の束(App の画面とバックエンド)。ダッシュボードとゲートウェイは、テストの代わり(app-gateway.ts)。
import { expect, test, type Page } from "@playwright/test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildWorktreeFixture, type WorktreeFixture } from "../../fixtures/worktrees.ts";
import { startFakeGateway, type FakeGateway } from "./app-gateway.ts";

let dir: string;
let fx: WorktreeFixture;
let gw: FakeGateway;

test.beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "rsv-app-e2e-"));
  fx = buildWorktreeFixture(join(dir, "w"));
  gw = await startFakeGateway(join(dir, "kc-home"), [fx.root]);
});
test.afterAll(async () => {
  await gw.stop();
  rmSync(dir, { recursive: true, force: true });
});

let count = 0;
/** チャットを 1 つ作り、その作業フォルダーを決めて、タブを開く。 */
async function openTab(page: Page, sessionDir: string | null): Promise<string> {
  const key = `dashboard:chat-e2e-${String(count++)}`;
  if (sessionDir !== null) gw.sessions.set(key, sessionDir);
  await page.goto(`${gw.origin}/?session=${encodeURIComponent(key)}`);
  return key;
}
const label = (page: Page) => page.getByLabel("比べているもの");
const branch = (page: Page) => page.getByRole("combobox", { name: "ブランチ" });

test("Kiro Crewへの組み込み/タブを開く", async ({ page }) => {
  await openTab(page, fx.main);
  await expect(label(page)).toContainText("このチャットの作業フォルダー");
  await expect(label(page)).toContainText("フォルダー main の feature/tree ↔ 基準 main");
  await expect(branch(page)).toHaveValue("feature/tree");
  await expect(page.locator('[data-path="src/app.ts"]')).toBeVisible();
  // ダッシュボードの文書に、画面の CSS を足さない(Shadow DOM の中だけ)
  expect(await page.evaluate(() => document.head.querySelectorAll("style").length)).toBe(0);
});

test("Kiro Crewへの組み込み/タブ-作業ツリーのチャット", async ({ page }) => {
  await openTab(page, fx.docs);
  await expect(label(page)).toContainText("作業ツリー wt-docs の feature/docs ↔ 基準 main");
  await expect(branch(page)).toHaveValue("feature/docs");
  await expect(page.locator('[data-path="docs/guide.md"]')).toBeVisible();
});

test("Kiro Crewへの組み込み/タブ-切り離した作業ツリー", async ({ page }) => {
  await openTab(page, fx.detached);
  await expect(label(page)).toContainText(
    `作業ツリー wt-detached の コミット ${fx.detachedSha}(ブランチではない) ↔ 基準 main`,
  );
  await expect(branch(page)).toHaveValue("main");
});

test("Kiro Crewへの組み込み/タブ-選んだフォルダーが先", async ({ page }) => {
  const key = await openTab(page, fx.main);
  await expect(branch(page)).toHaveValue("feature/tree");
  await page.getByText("別のフォルダーを開く").click();
  await page.getByRole("textbox", { name: "フォルダー" }).fill(fx.metrics);
  await page.getByRole("button", { name: "開く", exact: true }).click();
  await expect(label(page)).toContainText("選んだフォルダー");
  await expect(label(page)).toContainText("作業ツリー wt-metrics の feature/metrics ↔ 基準 main");
  // 同じチャットで開き直しても、選んだフォルダーのまま(チャットごとに覚える)
  await page.goto(`${gw.origin}/?session=${encodeURIComponent(key)}`);
  await expect(label(page)).toContainText("wt-metrics");
  // 別のチャットには、効かない
  await openTab(page, fx.main);
  await expect(label(page)).toContainText("このチャットの作業フォルダー");
  // 戻す
  await page.goto(`${gw.origin}/?session=${encodeURIComponent(key)}`);
  await page.getByRole("button", { name: "このチャットの作業フォルダーに戻す" }).click();
  await expect(label(page)).toContainText("フォルダー main の feature/tree");
});

test("Kiro Crewへの組み込み/タブ-作業ツリーを選ぶ", async ({ page }) => {
  await openTab(page, fx.main);
  const list = page.getByRole("region", { name: "作業ツリー" });
  await list.getByRole("button", { name: "wt-docs" }).click();
  await expect(label(page)).toContainText("選んだフォルダー");
  await expect(branch(page)).toHaveValue("feature/docs");
});

test("Kiro Crewへの組み込み/タブ-作業フォルダーがわからない", async ({ page }) => {
  await openTab(page, null);
  await expect(page.getByRole("status")).toContainText(
    "このチャットの作業フォルダーがわかりません",
  );
  const repos = page.getByRole("region", { name: "リポジトリ" });
  await expect(repos.getByRole("heading", { name: "main" })).toBeVisible();
  await repos.getByRole("button", { name: "wt-docs" }).click();
  await expect(label(page)).toContainText("作業ツリー wt-docs の feature/docs ↔ 基準 main");
});

test("Kiro Crewへの組み込み/タブ-範囲の外", async ({ page }) => {
  await openTab(page, tmpdir());
  await expect(page.getByRole("alert")).toContainText("範囲の外です");
});

test("Kiro Crewへの組み込み/タブ-ブランチを変えて差分を見る", async ({ page }) => {
  await openTab(page, fx.main);
  await branch(page).selectOption("feature/docs");
  const row = page.locator('[data-path="docs/guide.md"]');
  await row.getByRole("button", { name: "guide.md", exact: true }).click();
  const panel = page.getByRole("region", { name: "ファイルの中身" });
  await expect(panel.locator('.line[data-kind="added"]').first()).toBeVisible();
  // API は、すべて、App のバックエンド(逆プロキシ)を通り、開いたフォルダーを付けて送る
  expect(gw.proxied.some((t) => t.startsWith("/api/file-diff?") && t.includes("repo="))).toBe(true);
});
