// docs/機能-指標の残り.md のシナリオ。名前は、シナリオの id と同じにする。
// 対象は、test/fixtures/metrics-rest.ts が足す、feature/metrics-rest(基準は main)。中身の表は、そのファイルの先頭にある。
// feature/metrics-rest-missing は、重複コードと ruff のレポートがない(案内)。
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

const open = async (page: Page, ref = "feature/metrics-rest"): Promise<void> => {
  await page.goto(`/?ref=${encodeURIComponent(ref)}`);
  await expect(row(page, "lib/rest.py")).toBeVisible();
  await expect(panel(page)).toBeVisible();
  await settled(page);
};

const GREEN = "rgb(26, 127, 55)";
const YELLOW = "rgb(154, 103, 0)";
const RED = "rgb(207, 34, 46)";

test("指標の残り/重複コードを出す", async ({ page }) => {
  await open(page);
  // 増えた(赤)、減った(緑)
  await expect(badge(page, "lib/rest.py", "duplication")).toHaveText("重複コード 6.2% (+1.4pt)");
  await expect(badge(page, "lib/rest.py", "duplication")).toHaveCSS("color", RED);
  await expect(badge(page, "lib/fixed.py", "duplication")).toHaveText("重複コード 1% (-2.5pt)");
  await expect(badge(page, "lib/fixed.py", "duplication")).toHaveCSS("color", GREEN);
  // 5% 以上は、変わらなくても出る。基準が不明なら、そう出て、色は目安
  await expect(badge(page, "src/rest.ts", "duplication")).toHaveText("重複コード 5.5% (±0pt)");
  await expect(badge(page, "src/rest.ts", "duplication")).toHaveCSS("color", RED);
  await expect(badge(page, "lib/fresh.py", "duplication")).toHaveText("重複コード 8% (基準: 不明)");
  await expect(badge(page, "lib/fresh.py", "duplication")).toHaveCSS("color", RED);
  // 低くて変わらないもの、レポートに行がないものは、出ない
  await expect(badge(page, "lib/plain.py", "duplication")).toHaveCount(0);
  await expect(badge(page, "lib/worse.py", "duplication")).toHaveCount(0);
});

test("指標の残り/リントを出す", async ({ page }) => {
  await open(page);
  await expect(badge(page, "lib/rest.py", "lint")).toHaveText("リント 3 (-2)");
  await expect(badge(page, "lib/rest.py", "lint")).toHaveCSS("color", GREEN);
  await expect(badge(page, "lib/worse.py", "lint")).toHaveText("リント 5 (+3)");
  await expect(badge(page, "lib/worse.py", "lint")).toHaveCSS("color", RED);
  // ruff は、指摘のあるファイルだけを書く。行がなくなったファイルは、0 件(緑)
  await expect(badge(page, "lib/fixed.py", "lint")).toHaveText("リント 0 (-2)");
  await expect(badge(page, "lib/fixed.py", "lint")).toHaveCSS("color", GREEN);
  // 基準が不明なら、そう出て、色は目安(1〜9 件は黄)
  await expect(badge(page, "lib/fresh.py", "lint")).toHaveText("リント 1 (基準: 不明)");
  await expect(badge(page, "lib/fresh.py", "lint")).toHaveCSS("color", YELLOW);
  // TypeScript(ESLint)。複雑度の規則のメッセージは、数えない
  await expect(badge(page, "src/rest.ts", "lint")).toHaveText("リント 4 (-2)");
  await expect(badge(page, "src/rest.ts", "lint")).toHaveCSS("color", GREEN);
  // 0 件で変わらないものは、出ない
  await expect(badge(page, "lib/plain.py", "lint")).toHaveCount(0);
});

test("指標の残り/TODOの増減を出す", async ({ page }) => {
  await open(page);
  await expect(badge(page, "lib/rest.py", "todo")).toHaveText("TODO 3 (+2)");
  await expect(badge(page, "lib/rest.py", "todo")).toHaveCSS("color", RED);
  await expect(badge(page, "src/rest.ts", "todo")).toHaveText("TODO 0 (-1)");
  await expect(badge(page, "src/rest.ts", "todo")).toHaveCSS("color", GREEN);
  // 追加したファイルは、基準を 0 として、増えたものとして出る
  await expect(badge(page, "lib/fresh.py", "todo")).toHaveText("TODO 2 (+2)");
  await expect(badge(page, "lib/fresh.py", "todo")).toHaveCSS("color", RED);
  // 数が同じ(1 と 1)、どちらも 0 のものは、出ない
  await expect(badge(page, "lib/fixed.py", "todo")).toHaveCount(0);
  await expect(badge(page, "lib/plain.py", "todo")).toHaveCount(0);
});

test("指標の残り/説明と目安", async ({ page }) => {
  await open(page);
  const tip = page.getByRole("tooltip");
  await expect(tip).toHaveCount(0);
  await badge(page, "lib/rest.py", "duplication").hover();
  await expect(tip).toContainText("ほかの場所と同じ内容のコードが、ファイルの中で占める割合です");
  await expect(tip).toContainText("3% 未満が良い、3% 以上 5% 未満が注意、5% 以上が悪い");
  await expect(tip).toContainText("目安は一般的な値で、プロジェクトによって適した値は違います");
  await page.mouse.move(0, 0);
  await expect(tip).toHaveCount(0);
  // キーボードのフォーカスでも、同じ説明が出る
  await badge(page, "lib/rest.py", "lint").focus();
  await expect(tip).toContainText("コードの書き方の決まりを、ツールが自動で調べて、指摘した数です");
  await expect(tip).toContainText("0 件が良い、1〜9 件が注意、10 件以上が悪い");
  await badge(page, "lib/rest.py", "lint").blur();
  await expect(tip).toHaveCount(0);
  await badge(page, "lib/rest.py", "todo").hover();
  await expect(tip).toContainText("やり残しの印(TODO、FIXME、HACK、XXX)の数です");
  await expect(tip).toContainText("別の語の一部にも当たります");
  await expect(tip).toContainText("目安の値はなく、増えたら赤、減ったら緑");
  await page.mouse.move(0, 0);
  await expect(tip).toHaveCount(0);
});

test("指標の残り/ファイルの表", async ({ page }) => {
  await open(page);
  const t = table(page);
  const heads = t.getByRole("columnheader");
  await expect(heads).toHaveText([
    "ファイル",
    "カバレッジ",
    "複雑度",
    "結合度",
    "重複コード",
    "リント",
    "TODO",
  ]);
  for (const name of ["重複コード", "リント", "TODO"]) {
    const head = t.getByRole("columnheader", { name });
    await expect(head.locator(".metric-name")).toHaveCSS("text-decoration-style", "dotted");
    await expect(head.locator(".metric-name")).toHaveCSS("text-decoration-line", "underline");
  }
  await t.getByRole("columnheader", { name: "TODO" }).locator("button").hover();
  await expect(page.getByRole("tooltip")).toContainText("やり残しの印");
  await page.mouse.move(0, 0);
  const rest = t.locator('tr[data-file="lib/rest.py"]');
  await expect(rest.locator("td").nth(4)).toHaveText("6.2% (基準 4.8%、+1.4pt)");
  await expect(rest.locator("td").nth(4).locator("[data-tone]")).toHaveCSS("color", RED);
  await expect(rest.locator("td").nth(5)).toHaveText("3 (基準 5、-2)");
  await expect(rest.locator("td").nth(5).locator("[data-tone]")).toHaveCSS("color", GREEN);
  await expect(rest.locator("td").nth(6)).toHaveText("3 (基準 1、+2)");
  // 絞らない: バッジを出さないファイルの分も、表には出る。TODO は、同じでも出る(灰色)
  const plain = t.locator('tr[data-file="lib/plain.py"]');
  await expect(plain.locator("td").nth(4)).toHaveText("4% (基準 4%、±0pt)");
  await expect(plain.locator("td").nth(5)).toHaveText("0 (基準 0、±0)");
  await expect(plain.locator("td").nth(6)).toHaveText("0 (基準 0、±0)");
  await expect(plain.locator("td").nth(6).locator("[data-tone]")).toHaveAttribute(
    "data-tone",
    "gray",
  );
  // レポートにファイルの行がない(jscpd)は「不明」。追加したファイルの基準は、重複コードとリントは不明
  const worse = t.locator('tr[data-file="lib/worse.py"]');
  await expect(worse.locator("td").nth(4)).toHaveText("不明");
  const fresh = t.locator('tr[data-file="lib/fresh.py"]');
  await expect(fresh.locator("td").nth(4)).toHaveText("8% (基準: 不明)");
  await expect(fresh.locator("td").nth(6)).toHaveText("2 (基準 0、+2)");
  await expect(t.locator("tbody tr")).toHaveCount(7);
});

test("指標の残り/取れない指標の案内", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "feature/metrics-rest-missing");
  const g = guidance(page);
  // Python と TypeScript の重複コード、Python のリント、TypeScript の複雑度(もとから)
  await expect(g).toContainText("まだ出せない指標が 4 件あります。おすすめのツールがあります");
  const python = g.locator(".guidance-language", {
    has: page.getByRole("heading", { name: "Python" }),
  });
  const dup = python.locator('.guidance-metric[data-metric="duplication"] li.candidate');
  await expect(dup).toHaveCount(1);
  await expect(dup.locator(".recommended")).toHaveText("おすすめ");
  await expect(dup.locator("code").nth(0)).toHaveText("npm install --save-dev jscpd");
  await expect(dup.locator("code").nth(1)).toHaveText(
    "npx jscpd . --reporters json --output reports",
  );
  const lint = python.locator('.guidance-metric[data-metric="lint"] li.candidate');
  await expect(lint).toHaveCount(1);
  await expect(lint.locator(".recommended")).toHaveText("おすすめ");
  await expect(lint.locator("code").nth(0)).toHaveText("pip install ruff");
  await expect(lint.locator("code").nth(1)).toHaveText(
    "ruff check --output-format json . > ruff.json",
  );
  await lint.getByRole("button", { name: "レポートの作り方をコピー" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "ruff check --output-format json . > ruff.json",
  );
  // TypeScript のリントは、レポートがあるので、案内にない。TODO の案内は、出ない
  const ts = g.locator(".guidance-language", {
    has: page.getByRole("heading", { name: "TypeScript" }),
  });
  await expect(ts.locator('.guidance-metric[data-metric="lint"]')).toHaveCount(0);
  await expect(ts.locator('.guidance-metric[data-metric="duplication"]')).toHaveCount(1);
  await expect(g.locator('[data-metric="todo"]')).toHaveCount(0);
  await expect(g.getByText("TODO")).toHaveCount(0);
  // 取れない指標のバッジは、出ない。表には「未取得」と出る
  await expect(badge(page, "lib/rest.py", "duplication")).toHaveCount(0);
  await expect(badge(page, "lib/rest.py", "lint")).toHaveCount(0);
  const rest = table(page).locator('tr[data-file="lib/rest.py"]');
  await expect(rest.locator("td").nth(4)).toHaveText("未取得");
  await expect(rest.locator("td").nth(5)).toHaveText("未取得");
  // TODO は、レポートなしで出る
  await expect(badge(page, "lib/rest.py", "todo")).toHaveText("TODO 3 (+2)");
});

test("指標の残り/使わないと戻す", async ({ page }) => {
  await open(page, "feature/metrics-rest-missing");
  const g = guidance(page);
  await expect(g).toContainText("4 件");
  await g.getByRole("button", { name: "Pythonのリントを使わない" }).click();
  await expect(guidance(page)).toContainText("まだ出せない指標が 3 件あります");
  await expect(hiddenList(page)).toContainText("Python のリント");
  await expect(guidance(page).locator('[data-metric="lint"]')).toHaveCount(0);
  // 開き直しても、消えたまま
  await open(page, "feature/metrics-rest-missing");
  await expect(guidance(page)).toContainText("3 件");
  await expect(hiddenList(page)).toContainText("Python のリント");
  // 戻す
  await hiddenList(page).getByRole("button", { name: "Pythonのリントを戻す" }).click();
  await expect(hiddenList(page)).toHaveCount(0);
  await expect(guidance(page)).toContainText("まだ出せない指標が 4 件あります");
  const stored = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
  expect(stored).toContain("rsv.hidden-metrics:sample");
});

test("指標の残り/ファイルの並びを保つ", async ({ page }) => {
  await open(page);
  const r = row(page, "lib/rest.py");
  const xs = await Promise.all(
    [
      r.locator("button.name"),
      r.locator(".add"),
      r.locator(".del"),
      r.locator(".status"),
      r.locator('[data-metric="coverage"]'),
      r.locator('[data-metric="complexity"]'),
      r.locator('[data-metric="duplication"]'),
      r.locator('[data-metric="lint"]'),
      r.locator('[data-metric="todo"]'),
    ].map(async (l) => (await l.boundingBox())?.x ?? -1),
  );
  expect(xs.every((x) => x >= 0)).toBe(true);
  expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  const radius = async (l: Locator): Promise<string> =>
    l.evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
  for (const metric of ["duplication", "lint", "todo"]) {
    expect(await radius(r.locator(".status"))).toBe(
      await radius(badge(page, "lib/rest.py", metric)),
    );
  }
  expect(parseFloat(await radius(badge(page, "lib/rest.py", "todo")))).toBeGreaterThan(8);
});

test("指標の残り/削除したファイルのTODO", async ({ page }) => {
  await open(page);
  // TODO を含んでいたファイルの行に、「TODO ▼3」が緑で出る。ほかの指標のバッジは出ない
  await expect(badge(page, "lib/gone_todo.py", "todo")).toHaveText("TODO ▼3");
  await expect(badge(page, "lib/gone_todo.py", "todo")).toHaveCSS("color", GREEN);
  await expect(row(page, "lib/gone_todo.py").locator(".metric-badge")).toHaveCount(1);
  // TODO を含まなかったファイルには、出ない
  await expect(row(page, "lib/gone_clean.py").locator("button.name")).toBeVisible();
  await expect(row(page, "lib/gone_clean.py").locator(".metric-badge")).toHaveCount(0);
  // 説明は、ほかのバッジと同じ
  await badge(page, "lib/gone_todo.py", "todo").hover();
  await expect(page.getByRole("tooltip")).toContainText(
    "やり残しの印(TODO、FIXME、HACK、XXX)の数です",
  );
  await page.mouse.move(0, 0);
  // 表に、そのファイルの行がある。TODO の欄だけに、中身が出る
  const gone = table(page).locator('tr[data-file="lib/gone_todo.py"]');
  await expect(gone.locator("td").nth(6)).toHaveText("▼3 (基準 3)");
  await expect(gone.locator("td").nth(6).locator("[data-tone]")).toHaveCSS("color", GREEN);
  for (const n of [1, 2, 3, 4, 5]) await expect(gone.locator("td").nth(n)).toHaveText("");
  await expect(table(page).locator('tr[data-file="lib/gone_clean.py"]')).toHaveCount(0);
});
