// docs/機能-差分の表示.md のシナリオ。名前は、シナリオの id と同じにする。
// 対象は、test/fixtures/change-tree.ts が作る小さなリポジトリ(HEAD は feature/tree、基準は main)。
import { expect, test, type Locator, type Page } from "@playwright/test";

const open = (page: Page, path: string): Promise<void> =>
  page
    .locator(`[data-path="${path}"]`)
    .getByRole("button", { name: path.slice(path.lastIndexOf("/") + 1), exact: true })
    .click();
const panel = (page: Page): Locator => page.getByRole("region", { name: "ファイルの中身" });
const lines = (page: Page, kind: "context" | "added" | "removed"): Locator =>
  panel(page).locator(`.line[data-kind="${kind}"] .text`);
const selectBranch = (page: Page, name: string): Promise<string[]> =>
  page.getByRole("combobox", { name: "ブランチ" }).selectOption(name);

test("差分の表示/ファイルを開く", async ({ page }) => {
  await page.goto("/");
  await expect(panel(page)).toHaveCount(0);
  await open(page, "src/app.ts");
  await expect(panel(page).getByRole("heading", { name: "src/app.ts" })).toBeVisible();
  await expect(panel(page).getByRole("button", { name: "差分" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(lines(page, "removed")).toHaveText(["b"]);
  await expect(lines(page, "added")).toHaveText(["B", "d"]);
  await expect(lines(page, "context")).toHaveText(["a", "c"]);
  const del = panel(page).locator('.line[data-kind="removed"]');
  await expect(del.locator(".old")).toHaveText("2");
  await expect(del.locator(".new")).toHaveText("");
  await expect(del.locator(".mark")).toHaveText("-");
  const add = panel(page).locator('.line[data-kind="added"]').first();
  await expect(add.locator(".old")).toHaveText("");
  await expect(add.locator(".new")).toHaveText("2");
  await expect(add.locator(".mark")).toHaveText("+");
});

test("差分の表示/全体に切り替える", async ({ page }) => {
  await page.goto("/");
  await selectBranch(page, "feature/diff");
  await open(page, "src/long.txt");
  const all = panel(page).locator(".line");
  await expect(all).toHaveCount(13);
  await expect(panel(page).getByText("変更のない行を省きました")).toHaveCount(1);
  await expect(panel(page).getByText("line 15", { exact: true })).toHaveCount(0);

  await panel(page).getByRole("button", { name: "ファイル全体" }).click();
  await expect(panel(page).getByRole("button", { name: "ファイル全体" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(all).toHaveCount(32);
  await expect(panel(page).getByText("変更のない行を省きました")).toHaveCount(0);
  await expect(panel(page).getByText("line 15", { exact: true })).toBeVisible();
  await expect(lines(page, "removed")).toHaveText(["line 3"]);
  await expect(lines(page, "added")).toHaveText(["line 3 changed", "line 28b"]);

  await panel(page).getByRole("button", { name: "差分" }).click();
  await expect(all).toHaveCount(13);
  await expect(panel(page).getByText("line 15", { exact: true })).toHaveCount(0);
});

test("差分の表示/追加のファイル", async ({ page }) => {
  await page.goto("/");
  await open(page, "src/new.ts");
  await expect(lines(page, "added")).toHaveText(["1", "2", "3", "4"]);
  await expect(lines(page, "removed")).toHaveCount(0);
  await expect(lines(page, "context")).toHaveCount(0);
});

test("差分の表示/削除のファイル", async ({ page }) => {
  await page.goto("/");
  await open(page, "src/old.ts");
  await expect(lines(page, "removed")).toHaveText(["x", "y"]);
  await expect(lines(page, "added")).toHaveCount(0);
  await panel(page).getByRole("button", { name: "ファイル全体" }).click();
  await expect(lines(page, "removed")).toHaveText(["x", "y"]);
});

test("差分の表示/文字でないファイル", async ({ page }) => {
  await page.goto("/");
  await open(page, "assets/logo.png");
  await expect(panel(page).getByText("中身が文字でないので、出せません")).toBeVisible();
  await expect(panel(page).locator(".line")).toHaveCount(0);
  await expect(panel(page).getByRole("button")).toHaveCount(0);
});

test("差分の表示/秘密のファイル", async ({ page }) => {
  await page.goto("/");
  await open(page, ".env");
  await expect(
    panel(page).getByText("鍵や認証情報のファイルなので、中身は出しません"),
  ).toBeVisible();
  await expect(panel(page).locator(".line")).toHaveCount(0);
  await expect(panel(page).getByRole("button")).toHaveCount(0);
  await expect(page.getByText("SECRET")).toHaveCount(0);
  await expect(page.getByText("TOKEN")).toHaveCount(0);
});

test("差分の表示/ファイルを選び替える", async ({ page }) => {
  await page.goto("/");
  await open(page, "src/app.ts");
  await expect(lines(page, "removed")).toHaveText(["b"]);
  await open(page, "src/new.ts");
  await expect(panel(page).getByRole("heading", { name: "src/new.ts" })).toBeVisible();
  await expect(panel(page).getByRole("heading")).toHaveCount(1);
  await expect(lines(page, "added")).toHaveText(["1", "2", "3", "4"]);
  await expect(lines(page, "removed")).toHaveCount(0);
});

test("差分の表示/ブランチを替える", async ({ page }) => {
  await page.goto("/");
  await open(page, "src/app.ts");
  await expect(panel(page)).toHaveCount(1);
  await selectBranch(page, "feature/docs");
  await expect(page.locator('[data-path="docs/guide.md"]')).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
});

test("差分の表示/記号をそのまま出す", async ({ page }) => {
  await page.goto("/");
  await selectBranch(page, "feature/diff");
  await open(page, "docs/markup.txt");
  await expect(lines(page, "added")).toHaveText([
    `<img src=x onerror="document.title='pwned'">`,
    "a & b &amp; c",
  ]);
  await expect(panel(page).locator("img")).toHaveCount(0);
  expect(await page.title()).not.toBe("pwned");
});
