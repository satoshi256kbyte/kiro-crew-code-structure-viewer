// 注意キーワードの E2E の、共通の部品。
import { expect, type Locator, type Page } from "@playwright/test";

export const row = (page: Page, path: string): Locator => page.locator(`.row[data-path="${path}"]`);
export const badge = (page: Page, path: string, keyword: string): Locator =>
  row(page, path).locator(`button.keyword-badge[data-metric="${keyword}"]`);
export const badges = (page: Page, path: string): Locator =>
  row(page, path).locator("button.keyword-badge");
export const more = (page: Page, path: string): Locator =>
  row(page, path).locator("button.keyword-more");
export const summary = (page: Page): Locator =>
  page.getByRole("region", { name: "注意キーワード" });
export const summaryBadges = (page: Page): Locator => summary(page).locator("button.keyword-badge");
export const orderToggle = (page: Page): Locator =>
  summary(page).getByRole("button", { name: "危険度の順を変える" });
export const orderList = (page: Page): Locator =>
  summary(page).getByRole("list", { name: "危険度の順" });
export const editToggle = (page: Page): Locator =>
  summary(page).getByRole("button", { name: "キーワードを足す、外す" });
export const addForm = (page: Page): Locator =>
  summary(page).getByRole("group", { name: "キーワードを足す" });
export const resetButton = (page: Page): Locator =>
  summary(page).getByRole("button", { name: "初期に戻す", exact: true });

export const open = async (
  page: Page,
  ref = "feature/keywords",
  path = "lib/runner.py",
): Promise<void> => {
  await page.goto(`/?ref=${encodeURIComponent(ref)}`);
  await expect(row(page, path)).toBeVisible();
  await expect(summary(page)).toBeVisible();
  // 指標の読み込みが終わるまで待つ。終わると、行にバッジが足され、配置が動く。
  // 待たずにマウスを載せると、動いた先のバッジに、載せ直される(説明が別のバッジのものになる)
  await expect(page.getByRole("region", { name: "指標", exact: true })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "指標", exact: true }).getByText("読み込み中"),
  ).toHaveCount(0);
};

export const openOrder = async (page: Page): Promise<void> => {
  if ((await orderToggle(page).getAttribute("aria-expanded")) !== "true") {
    await orderToggle(page).click();
  }
  await expect(orderList(page)).toBeVisible();
};

export const openEdit = async (page: Page): Promise<void> => {
  if ((await editToggle(page).getAttribute("aria-expanded")) !== "true") {
    await editToggle(page).click();
  }
  await expect(addForm(page)).toBeVisible();
};

/** 分類の順の一覧の、分類の名前(内部の名前)を、上から返す。 */
export const orderIds = (page: Page): Promise<string[]> =>
  orderList(page)
    .locator("> li")
    .evaluateAll((items) => items.map((li) => li.getAttribute("data-category") ?? ""));

export interface NewKeyword {
  name: string;
  text: string;
  language?: "すべて" | "Python" | "TypeScript";
  category?: string;
  newCategory?: string;
}

/** 「キーワードを足す」の欄を埋めて、「足す」を押す。 */
export const addKeyword = async (page: Page, k: NewKeyword): Promise<void> => {
  await openEdit(page);
  const form = addForm(page);
  await form.getByLabel("名前", { exact: true }).fill(k.name);
  await form.getByLabel("探す文字").fill(k.text);
  await form.getByLabel("言語").selectOption({ label: k.language ?? "すべて" });
  if (k.newCategory !== undefined) {
    await form.getByLabel("分類", { exact: true }).selectOption({ label: "新しい分類" });
    await form.getByLabel("新しい分類の名前").fill(k.newCategory);
  } else {
    await form
      .getByLabel("分類", { exact: true })
      .selectOption({ label: k.category ?? "OSコマンド" });
  }
  await form.getByRole("button", { name: "足す", exact: true }).click();
};

export const GREEN = "rgb(26, 127, 55)";
export const RED = "rgb(207, 34, 46)";
export const GRAY = "rgb(101, 109, 118)";
