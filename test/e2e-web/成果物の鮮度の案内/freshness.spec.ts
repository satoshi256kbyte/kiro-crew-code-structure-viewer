// docs/機能-成果物の鮮度の案内.md のシナリオ。名前は、シナリオの id と同じにする。
// 対象は、test/fixtures/freshness.ts が作る、feature/fresh-*(基準は main。コミットの時刻は、2020-01-01 の決まった時刻)。
import { expect, test, type Locator, type Page } from "@playwright/test";
import { settled } from "../settled";

const notices = (page: Page): Locator => page.getByRole("region", { name: "成果物の鮮度の案内" });
const notice = (page: Page, metric: string): Locator =>
  notices(page).locator(`.freshness-notice[data-metric="${metric}"]`);
const row = (page: Page, path: string): Locator => page.locator(`.row[data-path="${path}"]`);
const badge = (page: Page, path: string, metric: string): Locator =>
  row(page, path).locator(`button.metric-badge[data-metric="${metric}"]`);
const snoozedList = (page: Page): Locator =>
  page.getByRole("group", { name: "いまは気にしないと選んだ知らせ" });

const open = async (page: Page, ref: string, firstPath: string): Promise<void> => {
  await page.goto(`/?ref=${encodeURIComponent(ref)}`);
  await expect(row(page, firstPath)).toBeVisible();
  await expect(page.getByRole("region", { name: "指標", exact: true })).toBeVisible();
  await settled(page);
};

const STALE =
  "このレポートは、コードの変更より前に作られたようです。テストなどを、もう一度実行してください。";

test("成果物の鮮度の案内/古いかもしれないレポートを知らせる", async ({ page }) => {
  await open(page, "feature/fresh-stale", "lib/fs.py");
  const python = notices(page).locator(".guidance-language").filter({ hasText: "Python" });
  const n = python.locator('.freshness-notice[data-metric="coverage"]');
  await expect(n).toContainText(STALE);
  await expect(n).toContainText("古いかもしれません");
  await expect(n).toContainText("レポート coverage.xml: 2020-01-01 08:00(UTC)");
  await expect(n).toContainText("いちばん新しい変更: 2020-01-01 10:00(UTC)");
  await expect(n).toContainText("変更の 2 時間前にできました");
  await expect(n).toHaveAttribute("data-state", "stale");
});

test("成果物の鮮度の案内/新しいレポートは知らせない", async ({ page }) => {
  await open(page, "feature/fresh-stale", "lib/fs.py");
  // TypeScript のカバレッジ(coverage/lcov.info)は、src/fs.ts より新しい
  await expect(
    notices(page).locator(".guidance-language").filter({ hasText: "TypeScript" }),
  ).toHaveCount(0);
  await expect(notices(page).locator(".freshness-notice")).toHaveCount(1);
});

test("成果物の鮮度の案内/変えたファイルがレポートにない", async ({ page }) => {
  await open(page, "feature/fresh-notcovered", "lib/nc.py");
  const n = notice(page, "coverage");
  await expect(n).toHaveAttribute("data-state", "not-covered");
  await expect(n).toContainText(
    "このレポートに、変えたファイルが入っていません。テストなどを、もう一度実行してください。",
  );
  await expect(n).toContainText("古いかもしれません");
});

test("成果物の鮮度の案内/コミットされたレポートが古い", async ({ page }) => {
  await open(page, "feature/fresh-stale", "lib/fs.py");
  const n = notice(page, "coverage");
  await expect(n).toContainText("(コミットの時刻)");
  await expect(n).toContainText("変更の 2 時間前にできました");
});

test("成果物の鮮度の案内/時計のずれは許す", async ({ page }) => {
  await open(page, "feature/fresh-skew", "lib/sk.py");
  await expect(notices(page)).toHaveCount(0);
  await expect(badge(page, "lib/sk.py", "coverage")).not.toContainText("かもしれない");
});

test("成果物の鮮度の案内/文書とテストだけの変更は気にしない", async ({ page }) => {
  // 文書と、生成されたファイル(.d.ts)だけの変更: どの知らせも出ない
  await open(page, "feature/fresh-docs", "lib/y.py");
  await expect(notices(page)).toHaveCount(0);
  // テストだけの変更: カバレッジだけ出て、複雑度は出ない
  await open(page, "feature/fresh-tests", "lib/x.py");
  await expect(notice(page, "coverage")).toHaveCount(1);
  await expect(notice(page, "complexity")).toHaveCount(0);
});

test("成果物の鮮度の案内/コマンドの例を付ける", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "feature/fresh-stale", "lib/fs.py");
  const n = notice(page, "coverage");
  await expect(n.locator("code")).toHaveText("pytest --cov --cov-report=xml");
  await expect(n).toContainText(
    "これは例です。お使いの環境のやり方に合わせてください。Sabun-miru は実行しません",
  );
  await n.getByRole("button", { name: /コマンドの例をコピー/ }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "pytest --cov --cov-report=xml",
  );
  // 実行のボタンは、ない
  await expect(notices(page).getByRole("button", { name: /実行/ })).toHaveCount(0);
});

test("成果物の鮮度の案内/いまは気にしないと戻す", async ({ page }) => {
  await open(page, "feature/fresh-stale", "lib/fs.py");
  await notice(page, "coverage")
    .getByRole("button", { name: /いまは気にしない/ })
    .click();
  await expect(notices(page)).toHaveCount(0);
  // 数字の印は、残る
  await expect(badge(page, "lib/fs.py", "coverage")).toContainText("かもしれない");
  await expect(snoozedList(page)).toContainText("Python のカバレッジ");
  // 開き直しても、消えたまま
  await page.reload();
  await expect(row(page, "lib/fs.py")).toBeVisible();
  await settled(page);
  await expect(notices(page)).toHaveCount(0);
  await expect(snoozedList(page)).toContainText("Python のカバレッジ");
  // 戻す
  await snoozedList(page).getByRole("button", { name: /戻す/ }).click();
  await expect(notice(page, "coverage")).toHaveCount(1);
  await expect(snoozedList(page)).toHaveCount(0);
});

test("成果物の鮮度の案内/数字に印を付ける", async ({ page }) => {
  await open(page, "feature/fresh-stale", "lib/fs.py");
  // 古いかもしれないレポートの数字: そのまま出て、印が付く
  await expect(badge(page, "lib/fs.py", "coverage")).toHaveText(
    "カバレッジ 50% (基準: 不明) かもしれない",
  );
  const cell = page
    .getByRole("table", { name: "ファイルごとの指標" })
    .locator('tr[data-file="lib/fs.py"]');
  await expect(cell.locator(".maybe-stale")).toHaveText("かもしれない");
  await expect(cell.locator(".maybe-stale")).toHaveAttribute("title", /古いかもしれません/);
  // 新しいレポートの数字には、印がない
  await expect(badge(page, "src/fs.ts", "coverage")).toHaveText("カバレッジ 50% (基準: 不明)");
  // 説明(マウスを載せる)にも、古いかもしれないと出る
  await badge(page, "lib/fs.py", "coverage").hover();
  await expect(page.getByRole("tooltip")).toContainText("数字は、古いかもしれません");
});

test("成果物の鮮度の案内/cdkoutが古い", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("combobox", { name: "ブランチ" }).selectOption("feature/fresh-cdk");
  await page.getByRole("tab", { name: "構成図" }).click();
  const view = page.getByRole("region", { name: "構成図" });
  await expect(view.getByRole("heading", { name: "構成図" })).toBeVisible();
  await settled(page);
  const stale = view.getByRole("region", { name: "cdk.out の鮮度の案内" });
  await expect(stale).toContainText(
    "この cdk.out は、コードの変更より前に作られたようです。cdk synth を、もう一度実行してください。",
  );
  await expect(stale).toContainText("古いかもしれません");
  await expect(stale.locator("code")).toHaveText("cd 'fcdk' && cdk synth");
  await expect(stale).toContainText("これは例です。お使いの環境のやり方に合わせてください");
  // 図は、そのまま出る
  await expect(view.locator("g.box").first()).toBeVisible();
  // いまは気にしないと、戻す
  await stale.getByRole("button", { name: /いまは気にしない/ }).click();
  await expect(stale).toHaveCount(0);
  const list = view.getByRole("group", { name: "いまは気にしないと選んだ知らせ" });
  await expect(list).toContainText("cdk.out(フォルダー fcdk)");
  await list.getByRole("button", { name: /戻す/ }).click();
  await expect(view.getByRole("region", { name: "cdk.out の鮮度の案内" })).toBeVisible();
});
