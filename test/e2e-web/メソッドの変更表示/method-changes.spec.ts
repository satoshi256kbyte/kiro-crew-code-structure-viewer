// docs/機能-メソッドの変更表示.md のシナリオ。名前は、シナリオの id と同じにする。
// 対象は、test/fixtures/change-tree.ts が作る小さなリポジトリ(feature/methods を選ぶ。基準は main)。
import { expect, test, type Locator, type Page } from "@playwright/test";
import { settled } from "../settled";

const diagram = (page: Page): Locator => page.getByRole("region", { name: "クラス図" });
const box = (page: Page, id: string): Locator => diagram(page).locator(`g.box[data-id="${id}"]`);
const rows = (page: Page, id: string): Locator => box(page, id).locator("g.method-row");
const legend = (page: Page): Locator => diagram(page).getByRole("group", { name: "図の見方" });
const openMethods = async (page: Page): Promise<void> => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "ブランチ" }).selectOption("feature/methods");
  await expect(box(page, "lib/shapes.py#Shape")).toBeVisible();
  await settled(page);
};

const GREEN = "rgb(26, 127, 55)";
const YELLOW = "rgb(154, 103, 0)";
const RED = "rgb(207, 34, 46)";

test("メソッドの変更表示/追加と更新と削除の印", async ({ page }) => {
  await openMethods(page);
  const shape = rows(page, "lib/shapes.py#Shape");
  await expect(shape.locator(".method")).toHaveText([
    "perimeter",
    "new_name",
    "scale",
    "describe",
    "old_name",
    "area",
    "second",
    "first",
  ]);
  await expect(shape.locator(".mark")).toHaveText(["~", "+", "+", "-", "-"]);
  const perimeter = shape.nth(0);
  await expect(perimeter).toHaveAttribute("data-status", "modified");
  await expect(perimeter.locator(".mark")).toHaveCSS("fill", YELLOW);
  const added = shape.nth(1);
  await expect(added).toHaveAttribute("data-status", "added");
  await expect(added.locator(".mark")).toHaveCSS("fill", GREEN);
  await expect(added.locator(".method")).toHaveCSS("fill", GREEN);
  const deleted = shape.nth(3);
  await expect(deleted).toHaveAttribute("data-status", "deleted");
  await expect(deleted.locator(".mark")).toHaveCSS("fill", RED);
  await expect(deleted.locator(".method")).toHaveText("describe");
  const plain = shape.nth(5);
  await expect(plain).toHaveAttribute("data-status", "unchanged");
  await expect(plain.locator(".mark")).toHaveCount(0);
});

test("メソッドの変更表示/名前の変更", async ({ page }) => {
  await openMethods(page);
  const shape = rows(page, "lib/shapes.py#Shape");
  await expect(shape.filter({ hasText: "old_name" })).toHaveAttribute("data-status", "deleted");
  await expect(shape.filter({ hasText: "new_name" })).toHaveAttribute("data-status", "added");
  const label = rows(page, "src/labels.ts#ラベル$");
  await expect(label.filter({ hasText: "旧$名" })).toHaveAttribute("data-status", "deleted");
  await expect(label.filter({ hasText: "新$名" })).toHaveAttribute("data-status", "added");
});

test("メソッドの変更表示/文字が同じなら変更なし", async ({ page }) => {
  await openMethods(page);
  const shape = rows(page, "lib/shapes.py#Shape");
  for (const name of ["first", "second"]) {
    const row = shape.filter({ hasText: name });
    await expect(row).toHaveAttribute("data-status", "unchanged");
    await expect(row.locator(".mark")).toHaveCount(0);
  }
  await expect(shape.filter({ hasText: "perimeter" })).toHaveAttribute("data-status", "modified");
});

test("メソッドの変更表示/クラスの状態と印", async ({ page }) => {
  await openMethods(page);
  for (const id of ["lib/shapes.py#Circle", "lib/gone.py#Gone", "lib/shapes.py#Fixed"]) {
    await expect(box(page, id)).toBeVisible();
    await expect(rows(page, id).locator(".mark")).toHaveCount(0);
    await expect(rows(page, id)).not.toHaveCount(0);
  }
  await expect(box(page, "lib/shapes.py#Circle").locator("rect.frame")).toHaveCSS("stroke", GREEN);
  await expect(box(page, "lib/gone.py#Gone").locator("rect.frame")).toHaveCSS("stroke", RED);
});

test("メソッドの変更表示/20を超えるとき", async ({ page }) => {
  await openMethods(page);
  const big = rows(page, "src/big.ts#Big");
  await expect(big).toHaveCount(20);
  await expect(big.locator(".method").nth(0)).toHaveText("m21");
  await expect(big.locator(".method").nth(1)).toHaveText("m22");
  await expect(big.nth(0)).toHaveAttribute("data-status", "modified");
  await expect(big.locator(".method").nth(2)).toHaveText("m01");
  await expect(box(page, "src/big.ts#Big").locator(".more")).toHaveText("ほか 2 個");
});

test("メソッドの変更表示/図の見方", async ({ page }) => {
  await openMethods(page);
  const items = ["箱", "継承の線", "利用の線", "枠の色", "メソッドの印"];
  await expect(legend(page).getByRole("button")).toHaveText(items);
  const tip = legend(page).getByRole("tooltip");
  await expect(tip).toHaveCount(0);
  await legend(page).getByRole("button", { name: "メソッドの印" }).hover();
  await expect(tip).toHaveText(
    "箱の中のメソッド(機能)の名前の左に付く印です。緑の + は追加、黄の ~ は更新、赤の - は削除したメソッドです。印のないメソッドは、変わっていません。",
  );
  await diagram(page).getByRole("heading", { name: "クラス図" }).hover();
  await expect(tip).toHaveCount(0);
  await legend(page).getByRole("button", { name: "メソッドの印" }).focus();
  await expect(tip).toHaveText(/緑の \+ は追加/);
  await legend(page).getByRole("button", { name: "メソッドの印" }).blur();
  await expect(tip).toHaveCount(0);
  const shape = rows(page, "lib/shapes.py#Shape");
  await expect(shape.nth(0).locator(".mark-area title")).toHaveText("更新したメソッド");
  await expect(shape.nth(1).locator(".mark-area title")).toHaveText("追加したメソッド");
  await expect(shape.nth(3).locator(".mark-area title")).toHaveText("削除したメソッド");
  await expect(shape.nth(3).locator(".mark")).toHaveAttribute("aria-label", "削除したメソッド");
});

test("メソッドの変更表示/記号をそのまま出す", async ({ page }) => {
  await openMethods(page);
  const label = rows(page, "src/labels.ts#ラベル$");
  await expect(label.locator(".method")).toHaveText(["新$名", "変わる$値", "旧$名", "保つ_値"]);
  await expect(label.locator(".mark")).toHaveText(["+", "~", "-"]);
  await expect(box(page, "src/labels.ts#ラベル$").locator(".name")).toHaveText("ラベル$");
});
