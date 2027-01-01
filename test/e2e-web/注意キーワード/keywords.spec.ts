// docs/機能-注意キーワード.md のシナリオ。名前は、シナリオの id と同じにする。
// 対象は、test/fixtures/change-tree.ts が作る小さなリポジトリ(feature/keywords を選ぶ。基準は main)。中身は test/fixtures/keywords.ts。
import { expect, test, type Locator, type Page } from "@playwright/test";

const row = (page: Page, path: string): Locator => page.locator(`.row[data-path="${path}"]`);
/** ファイルの行の、キーワードのバッジ(`data-metric` に、キーワードの名前が入る)。 */
const badge = (page: Page, path: string, keyword: string): Locator =>
  row(page, path).locator(`button.keyword-badge[data-metric="${keyword}"]`);
const badges = (page: Page, path: string): Locator =>
  row(page, path).locator("button.keyword-badge");
const more = (page: Page, path: string): Locator => row(page, path).locator("button.keyword-more");
const summary = (page: Page): Locator => page.getByRole("region", { name: "注意キーワード" });

const open = async (page: Page, ref = "feature/keywords"): Promise<void> => {
  await page.goto(`/?ref=${encodeURIComponent(ref)}`);
  await expect(row(page, "lib/runner.py")).toBeVisible();
  await expect(summary(page)).toBeVisible();
  // 指標の読み込みが終わるまで待つ。終わると、行にバッジが足され、配置が動く。
  // 待たずにマウスを載せると、動いた先のバッジに、載せ直される(説明が別のバッジのものになる)
  await expect(page.getByRole("region", { name: "指標", exact: true })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "指標", exact: true }).getByText("読み込み中"),
  ).toHaveCount(0);
};

const GREEN = "rgb(26, 127, 55)";
const RED = "rgb(207, 34, 46)";
const GRAY = "rgb(101, 109, 118)";

test("注意キーワード/行に出す", async ({ page }) => {
  await open(page);
  await expect(badge(page, "lib/runner.py", "subprocess")).toHaveText("subprocess 3 ▲1");
  await expect(badge(page, "lib/runner.py", "eval")).toHaveText("eval 1 ▲1");
  // 行の並び: 名前、行数の + と -、変更の状態、指標、注意キーワード
  const r = row(page, "lib/runner.py");
  const xs = await Promise.all(
    [
      r.locator("button.name"),
      r.locator(".add"),
      r.locator(".del"),
      r.locator(".status"),
      r.locator('[data-metric="coverage"]'),
      r.locator('[data-metric="complexity"]'),
      r.locator("button.keyword-badge").first(),
    ].map(async (l) => (await l.boundingBox())?.x ?? -1),
  );
  expect(xs.every((x) => x >= 0)).toBe(true);
  expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  // 危険度の順: eval、subprocess
  await expect(badges(page, "lib/runner.py")).toHaveText(["eval 1 ▲1", "subprocess 3 ▲1"]);
  // 当たりのない行には、何も出ない(ディレクトリの行にも出ない)
  await expect(row(page, "lib").locator("button.keyword-badge")).toHaveCount(0);
});

test("注意キーワード/増えたら赤、減ったら緑", async ({ page }) => {
  await open(page);
  await expect(badge(page, "lib/runner.py", "subprocess")).toHaveCSS("color", RED);
  await expect(badge(page, "lib/runner.py", "subprocess")).toHaveAttribute("data-tone", "red");
  await expect(badge(page, "src/loader.ts", "eval")).toHaveText("eval 1 ▼1");
  await expect(badge(page, "src/loader.ts", "eval")).toHaveCSS("color", GREEN);
  await expect(badge(page, "lib/steady.py", "subprocess")).toHaveText("subprocess 1 ±0");
  await expect(badge(page, "lib/steady.py", "subprocess")).toHaveCSS("color", GRAY);
});

test("注意キーワード/上位だけ出して省略を示す", async ({ page }) => {
  await open(page);
  await expect(badges(page, "lib/many.py")).toHaveText([
    "eval 1 ▲1",
    "os.system 1 ▲1",
    "pickle 2 ▲2",
  ]);
  await expect(more(page, "lib/many.py")).toHaveText("ほか 2 件を省略");
  await expect(more(page, "lib/many.py")).toHaveAttribute("aria-expanded", "false");
  await more(page, "lib/many.py").click();
  await expect(badges(page, "lib/many.py")).toHaveText([
    "eval 1 ▲1",
    "os.system 1 ▲1",
    "pickle 2 ▲2",
    "SELECT 1 ▲1",
    "md5 1 ▲1",
  ]);
  await expect(more(page, "lib/many.py")).toHaveText("上位だけ表示");
  await more(page, "lib/many.py").click();
  await expect(badges(page, "lib/many.py")).toHaveCount(3);
  await expect(more(page, "lib/many.py")).toHaveText("ほか 2 件を省略");
  // 上限以下の行には、省略のボタンが出ない
  await expect(more(page, "lib/runner.py")).toHaveCount(0);
});

test("注意キーワード/ブランチ全体のまとめ", async ({ page }) => {
  await open(page);
  const items = summary(page).locator("button.keyword-badge");
  await expect(items).toHaveText([
    "eval 3 ▼1",
    "subprocess 4 ▲1",
    "os.system 1 ▲1",
    "pickle 2 ▲2",
    "SELECT 1 ▲1",
  ]);
  const toggle = summary(page).locator("button.keyword-more");
  await expect(toggle).toHaveText("ほか 1 件を省略");
  await toggle.click();
  await expect(items).toHaveCount(6);
  await expect(items.last()).toHaveText("md5 1 ▲1");
  await expect(toggle).toHaveText("上位だけ表示");
  await toggle.click();
  await expect(items).toHaveCount(5);
  // 分類の名前が、そえられる
  await expect(summary(page)).toContainText("動的な実行");
  // 合計は、行の数の合計と一致する(eval の選んだブランチの数)
  const heads = await page
    .locator('.row[data-path] button.keyword-badge[data-metric="eval"]')
    .allTextContents();
  const sum = heads.reduce((s, t) => s + Number(/^eval (\d+) /.exec(t)?.[1] ?? 0), 0);
  expect(sum).toBe(3);
  await expect(summary(page).locator('button[data-metric="eval"]')).toContainText("eval 3");
});

test("注意キーワード/追加と削除", async ({ page }) => {
  await open(page);
  await expect(badge(page, "lib/many.py", "eval")).toHaveCSS("color", RED);
  await expect(badge(page, "lib/many.py", "eval")).toHaveText("eval 1 ▲1");
  await expect(badge(page, "lib/legacy_exec.py", "eval")).toHaveText("eval 0 ▼2");
  await expect(badge(page, "lib/legacy_exec.py", "eval")).toHaveCSS("color", GREEN);
});

test("注意キーワード/説明", async ({ page }) => {
  await open(page);
  const target = badge(page, "lib/runner.py", "eval");
  await target.hover();
  const tip = page.getByRole("tooltip");
  await expect(tip).toContainText("動的な実行");
  await expect(tip).toContainText("危険度 1/12");
  await expect(tip).toContainText(
    "外から来た文字が混ざると、意図しない処理を実行されるおそれがあり",
  );
  await expect(tip).toContainText("コメントや文字列の中の当たりも数えます");
  await page.mouse.move(0, 0);
  await expect(tip).toHaveCount(0);
  await badge(page, "lib/runner.py", "subprocess").focus();
  await expect(tip).toContainText("OSコマンド");
  await expect(tip).toContainText("危険度 2/12");
  await badge(page, "lib/runner.py", "subprocess").blur();
  await expect(tip).toHaveCount(0);
});

test("注意キーワード/対象外", async ({ page }) => {
  await open(page);
  await expect(row(page, "scripts/tool.go")).toBeVisible();
  await expect(badges(page, "scripts/tool.go")).toHaveCount(0);
  await expect(row(page, "config/server.key")).toBeVisible();
  await expect(badges(page, "config/server.key")).toHaveCount(0);
  // まとめに入らない(eval は、対応する言語のファイルだけの合計)
  await expect(summary(page).locator('button[data-metric="eval"]')).toContainText("eval 3 ▼1");
  await expect(summary(page)).not.toContainText("password");
});

test("注意キーワード/当たりがない", async ({ page }) => {
  await page.goto("/?ref=feature/nokeywords");
  await expect(row(page, "lib/clean.py")).toBeVisible();
  await expect(summary(page)).toContainText("注意キーワードはありません");
  await expect(page.locator("button.keyword-badge")).toHaveCount(0);
});
