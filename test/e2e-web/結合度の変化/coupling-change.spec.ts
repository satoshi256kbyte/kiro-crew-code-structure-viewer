// docs/機能-結合度の変化.md のシナリオ。名前は、シナリオの id と同じにする。
// 対象は、test/fixtures/change-tree.ts が作る小さなリポジトリ(feature/coupling を選ぶ。基準は main)。
// 基準の結合度: Grow 5、Shrink 4、Same 3、Gone 2、old.ts の Moved 1。選んだブランチ: Grow 7、Shrink 2、Same 3、new.ts の Moved 1、Brand 3。
import { expect, test, type Locator, type Page } from "@playwright/test";
import { settled } from "../settled";

const diagram = (page: Page): Locator => page.getByRole("region", { name: "クラス図" });
const box = (page: Page, id: string): Locator => diagram(page).locator(`g.box[data-id="${id}"]`);
const coupling = (page: Page, id: string): Locator => box(page, id).locator("g.coupling");

const open = async (page: Page): Promise<void> => {
  await page.goto("/?ref=feature/coupling");
  await expect(box(page, "src/cp/grow.ts#Grow")).toBeVisible();
  await settled(page);
};

const GREEN = "rgb(26, 127, 55)";
const RED = "rgb(207, 34, 46)";

test("結合度の変化/増えたら赤、減ったら緑", async ({ page }) => {
  await open(page);
  const grow = coupling(page, "src/cp/grow.ts#Grow");
  await expect(grow).toHaveText("結合度 7 ▲2");
  await expect(grow).toHaveAttribute("data-tone", "red");
  await expect(grow.locator("text")).toHaveCSS("fill", RED);
  const shrink = coupling(page, "src/cp/grow.ts#Shrink");
  await expect(shrink).toHaveText("結合度 2 ▼2");
  await expect(shrink).toHaveAttribute("data-tone", "green");
  await expect(shrink.locator("text")).toHaveCSS("fill", GREEN);
  // 文字が、バッジの枠からはみ出さない
  for (const badge of [grow, shrink]) {
    const frame = await badge.locator("rect.coupling-frame").boundingBox();
    const text = await badge.locator("text").boundingBox();
    expect(frame).not.toBeNull();
    expect(text).not.toBeNull();
    expect(text?.x ?? 0).toBeGreaterThanOrEqual((frame?.x ?? 0) - 0.5);
    expect((text?.x ?? 0) + (text?.width ?? 0)).toBeLessThanOrEqual(
      (frame?.x ?? 0) + (frame?.width ?? 0) + 0.5,
    );
  }
});

test("結合度の変化/同じとき", async ({ page }) => {
  await open(page);
  const same = coupling(page, "src/cp/grow.ts#Same");
  await expect(same).toHaveText("結合度 3 ±0");
  await expect(same).toHaveAttribute("data-tone", "green");
  await expect(same.locator("text")).toHaveCSS("fill", GREEN);
});

test("結合度の変化/基準にないクラス", async ({ page }) => {
  await open(page);
  // 追加したクラスと、ファイルを変えた(元は削除、新しい方は追加)クラス
  await expect(coupling(page, "src/cp/brand.ts#Brand")).toHaveText("結合度 3");
  await expect(coupling(page, "src/cp/new.ts#Moved")).toHaveText("結合度 1");
  await expect(box(page, "src/cp/new.ts#Moved")).toHaveAttribute("data-status", "added");
  await expect(coupling(page, "src/cp/brand.ts#Brand")).toHaveAttribute("data-tone", "green");
  await expect(coupling(page, "src/cp/brand.ts#Brand").locator("text")).toHaveCSS("fill", GREEN);
});

test("結合度の変化/削除したクラス", async ({ page }) => {
  await open(page);
  for (const id of ["src/cp/gone.ts#Gone", "src/cp/old.ts#Moved"]) {
    await expect(box(page, id)).toHaveAttribute("data-status", "deleted");
    await expect(box(page, id).locator("rect.frame")).toHaveClass(/deleted/);
  }
  await expect(coupling(page, "src/cp/gone.ts#Gone")).toHaveText("結合度 2");
  await expect(coupling(page, "src/cp/old.ts#Moved")).toHaveText("結合度 1");
});

test("結合度の変化/変更のないクラス", async ({ page }) => {
  await open(page);
  await expect(box(page, "src/cp/deps.ts#DepA")).toBeVisible();
  await expect(box(page, "src/cp/deps.ts#DepA")).toHaveAttribute("data-status", "unchanged");
  await expect(box(page, "src/cp/deps.ts#DepA").locator("g.coupling")).toHaveCount(0);
});

test("結合度の変化/ファイルの表", async ({ page }) => {
  await open(page);
  const cell = (file: string): Locator =>
    page
      .getByRole("table", { name: "ファイルごとの指標" })
      .locator(`tr[data-file="${file}"] td`)
      .nth(3);
  // grow.ts: 基準の最大 5(Grow)、選んだブランチの最大 7(Grow)
  await expect(cell("src/cp/grow.ts")).toHaveText("7 ▲2");
  await expect(cell("src/cp/grow.ts").locator("[data-tone]")).toHaveAttribute("data-tone", "red");
  await expect(cell("src/cp/grow.ts").locator("[data-tone]")).toHaveCSS("color", RED);
  // 追加したファイルは、基準がないので、差を出さない。色は目安
  await expect(cell("src/cp/brand.ts")).toHaveText("3");
  await expect(cell("src/cp/brand.ts").locator("[data-tone]")).toHaveCSS("color", GREEN);
  await expect(cell("src/cp/new.ts")).toHaveText("1");
});

test("結合度の変化/説明", async ({ page }) => {
  await open(page);
  const tip = page.getByRole("tooltip");
  const grow = coupling(page, "src/cp/grow.ts#Grow");
  await expect(tip).toHaveCount(0);
  await grow.hover();
  await expect(tip).toContainText("そのクラスが使っている(継承を含む)、ほかのクラスの数です");
  await expect(tip).toContainText("▲ は、基準ブランチから分かれたときより増えたこと");
  await expect(tip).toContainText("増えると赤、減ると緑で出ます");
  await page.mouse.move(0, 0);
  await expect(tip).toHaveCount(0);
  // キーボードのフォーカスでも、同じ説明が出る
  await coupling(page, "src/cp/grow.ts#Shrink").focus();
  await expect(tip).toContainText("▼ は減ったこと");
  await coupling(page, "src/cp/grow.ts#Shrink").blur();
  await expect(tip).toHaveCount(0);
  // 読み上げの文に、差が入る
  await expect(grow).toHaveAttribute("aria-label", "結合度 7、基準より 2 増えた");
  await expect(coupling(page, "src/cp/grow.ts#Shrink")).toHaveAttribute(
    "aria-label",
    "結合度 2、基準より 2 減った",
  );
  await expect(coupling(page, "src/cp/grow.ts#Same")).toHaveAttribute(
    "aria-label",
    "結合度 3、基準と同じ",
  );
  // 差のないバッジの説明には、記号の文を足さない
  await coupling(page, "src/cp/brand.ts#Brand").hover();
  await expect(tip).toContainText("そのクラスが使っている");
  await expect(tip).not.toContainText("▲");
});
