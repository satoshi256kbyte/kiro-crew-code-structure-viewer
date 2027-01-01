// docs/機能-変更ツリー.md のシナリオ。名前は、シナリオの id と同じにする。
// 対象は、test/fixtures/change-tree.ts が作る小さなリポジトリ(HEAD は feature/tree、基準は main)。
import { expect, test, type Page } from "@playwright/test";

const row = (page: Page, path: string) => page.locator(`[data-path="${path}"]`);

test("変更ツリー/初期表示", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("combobox", { name: "ブランチ" })).toHaveValue("feature/tree");
  await expect(page.getByText("基準ブランチ: main")).toBeVisible();
  await expect(page.getByText("変更したファイル: 6")).toBeVisible();
  await expect(page.getByLabel("合計").getByText("+7", { exact: true })).toBeVisible();
  await expect(page.getByLabel("合計").getByText("-3", { exact: true })).toBeVisible();
  await expect(row(page, "src")).toBeVisible();
  await expect(row(page, "src/app.ts")).toBeVisible();
  // main だけが進めた変更(README.md)は、差に入らない
  await expect(row(page, "README.md")).toHaveCount(0);
});

test("変更ツリー/追加更新削除", async ({ page }) => {
  await page.goto("/");
  const cases = [
    ["src/app.ts", "更新", "+2", "-1"],
    ["src/new.ts", "追加", "+4", "-0"],
    ["src/old.ts", "削除", "+0", "-2"],
    ["docs/日本語 ファイル.md", "追加", "+1", "-0"],
  ] as const;
  for (const [path, status, add, del] of cases) {
    const r = row(page, path);
    await expect(r.getByText(status, { exact: true })).toBeVisible();
    await expect(r.getByText(add, { exact: true })).toBeVisible();
    await expect(r.getByText(del, { exact: true })).toBeVisible();
  }
  const dir = row(page, "src");
  await expect(dir.getByText("+6", { exact: true })).toBeVisible();
  await expect(dir.getByText("-3", { exact: true })).toBeVisible();
});

test("変更ツリー/ブランチを選ぶ", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "ブランチ" }).selectOption("feature/docs");
  await expect(row(page, "docs/guide.md")).toBeVisible();
  await expect(row(page, "docs/guide.md").getByText("更新", { exact: true })).toBeVisible();
  await expect(row(page, "src")).toHaveCount(0);
  await expect(page.getByText("変更したファイル: 1")).toBeVisible();
});

test("変更ツリー/差がない", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "ブランチ" }).selectOption("feature/same");
  await expect(page.getByText("変更はありません")).toBeVisible();
  await expect(page.locator("[data-path]")).toHaveCount(0);
});

test("変更ツリー/基準ブランチを選ぶ", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "ブランチ" }).selectOption("main");
  await expect(page.getByText("変更はありません")).toBeVisible();
  await expect(page.locator("[data-path]")).toHaveCount(0);
});

test("変更ツリー/文字でないファイル", async ({ page }) => {
  await page.goto("/");
  const r = row(page, "assets/logo.png");
  await expect(r.getByText("追加", { exact: true })).toBeVisible();
  await expect(r.getByText(/^[+-]\d+$/)).toHaveCount(0);
  // 行数の合計に入らない(app.ts、new.ts、old.ts、日本語 ファイル.md だけ)
  await expect(page.getByLabel("合計").getByText("+7", { exact: true })).toBeVisible();
});

test("変更ツリー/秘密のファイル", async ({ page }) => {
  await page.goto("/");
  const r = row(page, ".env");
  await expect(r.getByText("追加", { exact: true })).toBeVisible();
  await expect(r.getByText(/^[+-]\d+$/)).toHaveCount(0);
  await expect(page.getByText("SECRET")).toHaveCount(0);
  await expect(page.getByLabel("合計").getByText("-3", { exact: true })).toBeVisible();
});
