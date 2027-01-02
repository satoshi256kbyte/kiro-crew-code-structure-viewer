// docs/機能-指標.md のシナリオ。名前は、シナリオの id と同じにする。
// 対象は、test/fixtures/change-tree.ts が作る小さなリポジトリ(feature/metrics を選ぶ。基準は main)。
// 基準には、レポート(coverage.xml、coverage/lcov.info、radon.json)がある。TypeScript の複雑度のレポートは、どこにもない。
import { expect, test, type Locator, type Page } from "@playwright/test";
import { settled } from "../settled";

const row = (page: Page, path: string): Locator => page.locator(`.row[data-path="${path}"]`);
const badge = (page: Page, path: string, metric: string): Locator =>
  row(page, path).locator(`button.metric-badge[data-metric="${metric}"]`);
const panel = (page: Page): Locator => page.getByRole("region", { name: "指標", exact: true });
const table = (page: Page): Locator => page.getByRole("table", { name: "ファイルごとの指標" });
const guidance = (page: Page): Locator => page.getByRole("region", { name: "指標の案内" });
const hiddenList = (page: Page): Locator =>
  page.getByRole("group", { name: "使わないと選んだ指標" });
const diagram = (page: Page): Locator => page.getByRole("region", { name: "クラス図" });
const box = (page: Page, id: string): Locator => diagram(page).locator(`g.box[data-id="${id}"]`);

const open = async (page: Page, ref = "feature/metrics"): Promise<void> => {
  await page.goto(`/?ref=${encodeURIComponent(ref)}`);
  await expect(row(page, "lib/calc.py")).toBeVisible();
  await expect(panel(page)).toBeVisible();
  await settled(page);
};

const GREEN = "rgb(26, 127, 55)";
const YELLOW = "rgb(154, 103, 0)";
const RED = "rgb(207, 34, 46)";
const GRAY = "rgb(101, 109, 118)";

test("指標/バッジを出す", async ({ page }) => {
  await open(page);
  await expect(badge(page, "lib/calc.py", "coverage")).toHaveText("カバレッジ 85% (+25pt)");
  await expect(badge(page, "lib/calc.py", "complexity")).toHaveText("複雑度 12 (+9)");
  await expect(badge(page, "src/calc.ts", "coverage")).toHaveText("カバレッジ 60% (-20pt)");
  // 行の並び: 名前、行数の + と -、変更の状態、指標のバッジ
  const r = row(page, "lib/calc.py");
  const xs = await Promise.all(
    [
      r.locator("button.name"),
      r.locator(".add"),
      r.locator(".del"),
      r.locator(".status"),
      r.locator('[data-metric="coverage"]'),
      r.locator('[data-metric="complexity"]'),
    ].map(async (l) => (await l.boundingBox())?.x ?? -1),
  );
  expect(xs.every((x) => x >= 0)).toBe(true);
  expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  // 状態のバッジと、指標のバッジは、同じ丸い作り
  const radius = async (l: Locator): Promise<string> =>
    l.evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
  expect(await radius(r.locator(".status"))).toBe(
    await radius(badge(page, "lib/calc.py", "coverage")),
  );
  expect(parseFloat(await radius(r.locator(".status")))).toBeGreaterThan(8);
});

test("指標/良くなったら緑、悪くなったら赤", async ({ page }) => {
  await open(page);
  await expect(badge(page, "lib/calc.py", "coverage")).toHaveCSS("color", GREEN);
  await expect(badge(page, "src/calc.ts", "coverage")).toHaveCSS("color", RED);
  await expect(badge(page, "lib/calc.py", "complexity")).toHaveCSS("color", RED);
  await expect(badge(page, "lib/calc.py", "coverage")).toHaveAttribute("data-tone", "green");
  await expect(badge(page, "lib/calc.py", "complexity")).toHaveAttribute("data-tone", "red");
});

test("指標/基準が不明", async ({ page }) => {
  await open(page);
  const extra = badge(page, "lib/extra.py", "coverage");
  await expect(extra).toHaveText("カバレッジ 70% (基準: 不明)");
  await expect(extra).toHaveCSS("color", YELLOW);
  // レポートはあるが、そのファイルの数字がないときは「不明」(灰色)
  await expect(badge(page, "lib/extra.py", "complexity")).toHaveText("複雑度 不明");
  await expect(badge(page, "lib/extra.py", "complexity")).toHaveCSS("color", GRAY);
  await expect(badge(page, "src/hub.ts", "coverage")).toHaveText("カバレッジ 不明");
});

test("指標/結合度をクラスの箱に出す", async ({ page }) => {
  await open(page);
  const coupling = (id: string): Locator => box(page, id).locator("g.coupling");
  // 基準の Calculator は、ほかのクラスを使っていない(0)。増えたので、目安(緑)より変化(赤)を優先する(結合度の変化)
  await expect(coupling("lib/calc.py#Calculator")).toContainText("結合度 2 ▲2");
  await expect(coupling("lib/calc.py#Calculator").locator("text")).toHaveCSS("fill", RED);
  await expect(coupling("src/hub.ts#Hub")).toContainText("結合度 6");
  await expect(coupling("src/hub.ts#Hub").locator("text")).toHaveCSS("fill", YELLOW);
  await expect(coupling("src/hub.ts#Mega")).toContainText("結合度 10");
  await expect(coupling("src/hub.ts#Mega").locator("text")).toHaveCSS("fill", RED);
  await expect(coupling("src/hub.ts#Part1")).toContainText("結合度 0");
  // 変更のないファイルから足したクラス(feature/classes の Store)には、出ない
  await page.goto("/?ref=feature/classes");
  await expect(box(page, "src/store.ts#Store")).toBeVisible();
  await expect(box(page, "src/store.ts#Store").locator("g.coupling")).toHaveCount(0);
  await expect(box(page, "src/order.ts#Order").locator("g.coupling")).toContainText("結合度 2");
});

test("指標/説明と目安", async ({ page }) => {
  await open(page);
  const tip = page.getByRole("tooltip");
  await expect(tip).toHaveCount(0);
  await badge(page, "lib/calc.py", "coverage").hover();
  await expect(tip).toContainText("テストが実行した行の割合です");
  await expect(tip).toContainText("80% 以上が良い、60% 以上 80% 未満が注意、60% 未満が悪い");
  await expect(tip).toContainText("目安は一般的な値で、プロジェクトによって適した値は違います");
  await page.mouse.move(0, 0);
  await expect(tip).toHaveCount(0);
  // キーボードのフォーカスでも、同じ説明が出る
  await badge(page, "lib/calc.py", "complexity").focus();
  await expect(tip).toContainText("処理の分かれ道(if や繰り返しなど)の多さです");
  await expect(tip).toContainText("1〜10 が良い、11〜20 が注意、21 以上が悪い");
  await badge(page, "lib/calc.py", "complexity").blur();
  await expect(tip).toHaveCount(0);
  // クラスの箱の結合度
  await box(page, "src/hub.ts#Hub").locator("g.coupling").hover();
  await expect(tip).toContainText("そのクラスが使っている(継承を含む)、ほかのクラスの数です");
  await expect(tip).toContainText("5 以下が良い、6〜9 が注意、10 以上が悪い");
  await page.mouse.move(0, 0);
  await expect(tip).toHaveCount(0);
});

test("指標/ファイルの表", async ({ page }) => {
  await open(page);
  const t = table(page);
  for (const name of ["カバレッジ", "複雑度", "結合度"]) {
    const head = t.getByRole("columnheader", { name });
    await expect(head).toBeVisible();
    await expect(head.locator(".metric-name")).toHaveCSS("text-decoration-style", "dotted");
    await expect(head.locator(".metric-name")).toHaveCSS("text-decoration-line", "underline");
  }
  await t.getByRole("columnheader", { name: "結合度" }).locator("button").hover();
  await expect(page.getByRole("tooltip")).toContainText("そのクラスが使っている");
  await page.mouse.move(0, 0);
  const calc = t.locator('tr[data-file="lib/calc.py"]');
  await expect(calc.locator("td").nth(0)).toHaveText("lib/calc.py");
  await expect(calc.locator("td").nth(1)).toHaveText("85% (基準 60%、+25pt)");
  await expect(calc.locator("td").nth(1).locator("[data-tone]")).toHaveCSS("color", GREEN);
  await expect(calc.locator("td").nth(2)).toHaveText("12 (基準 3、+9)");
  // 基準の Calculator は 0。増えたので、差が付く(結合度の変化)
  await expect(calc.locator("td").nth(3)).toHaveText("2 ▲2");
  const extra = t.locator('tr[data-file="lib/extra.py"]');
  await expect(extra.locator("td").nth(1)).toHaveText("70% (基準: 不明)");
  await expect(extra.locator("td").nth(2)).toHaveText("不明");
  const hub = t.locator('tr[data-file="src/hub.ts"]');
  await expect(hub.locator("td").nth(2)).toHaveText("未取得");
  // ファイルの結合度は、そのファイルのクラスのうち、いちばん高い値
  await expect(hub.locator("td").nth(3)).toHaveText("10");
  await expect(t.locator("tbody tr")).toHaveCount(4);
});

test("指標/取れない指標の案内", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  const g = guidance(page);
  await expect(g).toContainText("まだ出せない指標が 1 件あります。おすすめのツールがあります");
  await expect(g.getByRole("heading", { name: "TypeScript" })).toBeVisible();
  await expect(g.getByRole("heading", { name: "Python" })).toHaveCount(0);
  const tools = g.locator("li.candidate");
  await expect(tools).toHaveCount(2);
  await expect(tools.nth(0)).toContainText("ESLint");
  await expect(tools.nth(0).locator(".recommended")).toHaveText("おすすめ");
  await expect(tools.nth(1)).toContainText("lizard");
  await expect(g.locator(".recommended")).toHaveCount(1);
  await expect(tools.nth(0).locator("code").nth(0)).toHaveText("npm install --save-dev eslint");
  await expect(tools.nth(0).locator("code").nth(1)).toContainText("eslint-report.json");
  // コピーできる
  await tools.nth(0).getByRole("button", { name: "入れ方をコピー" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "npm install --save-dev eslint",
  );
  await tools.nth(1).getByRole("button", { name: "レポートの作り方をコピー" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "lizard --csv . > lizard.csv",
  );
  // 取れないバッジは「未取得」
  await expect(badge(page, "src/calc.ts", "complexity")).toHaveText("複雑度 未取得");
  await expect(badge(page, "src/calc.ts", "complexity")).toHaveCSS("color", GRAY);
  // ツールは、自動では入れない: 取れる指標の案内は出ない
  await expect(g.getByText("カバレッジ")).toHaveCount(0);
});

test("指標/使わないと戻す", async ({ page }) => {
  await open(page);
  const g = guidance(page);
  await expect(g).toContainText("1 件");
  await g.getByRole("button", { name: "使わない" }).click();
  await expect(guidance(page)).toHaveCount(0);
  await expect(page.getByText("まだ出せない指標が")).toHaveCount(0);
  await expect(hiddenList(page)).toContainText("TypeScript の複雑度");
  // 開き直しても、消えたまま
  await open(page);
  await expect(guidance(page)).toHaveCount(0);
  await expect(hiddenList(page)).toContainText("TypeScript の複雑度");
  // 戻す
  await hiddenList(page).getByRole("button", { name: "戻す" }).click();
  await expect(hiddenList(page)).toHaveCount(0);
  await expect(guidance(page)).toContainText("まだ出せない指標が 1 件あります");
  // 対象のリポジトリには書かない: 覚えるのは、ブラウザだけ
  const stored = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
  expect(stored).toContain("rsv.hidden-metrics:sample");
});

test("指標/対応しない言語", async ({ page }) => {
  await page.goto("/");
  await expect(row(page, "src/app.ts")).toBeVisible();
  await expect(row(page, "docs/日本語 ファイル.md").locator("button.name")).toBeVisible();
  await expect(row(page, "docs/日本語 ファイル.md").locator(".metric-badge")).toHaveCount(0);
  await expect(row(page, ".env").locator(".metric-badge")).toHaveCount(0);
  await expect(row(page, "src/old.ts").locator(".metric-badge")).toHaveCount(0);
  await expect(row(page, "src/app.ts").locator(".metric-badge")).toHaveCount(2);
  const files = table(page).locator("tbody tr");
  await expect(files).toHaveCount(2);
  await expect(files.nth(0).locator("td").nth(0)).toHaveText("src/app.ts");
  await expect(files.nth(1).locator("td").nth(0)).toHaveText("src/new.ts");
});
