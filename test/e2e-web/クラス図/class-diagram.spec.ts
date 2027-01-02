// docs/機能-クラス図.md のシナリオ。名前は、シナリオの id と同じにする。
// 対象は、test/fixtures/change-tree.ts が作る小さなリポジトリ(HEAD は feature/tree、基準は main)。
import { expect, test, type Locator, type Page } from "@playwright/test";
import { settled } from "../settled";

const diagram = (page: Page): Locator => page.getByRole("region", { name: "クラス図" });
const box = (page: Page, id: string): Locator => diagram(page).locator(`g.box[data-id="${id}"]`);
const edge = (page: Page, from: string, to: string): Locator =>
  diagram(page).locator(`line.edge[data-from="${from}"][data-to="${to}"]`);
const legend = (page: Page): Locator => diagram(page).getByRole("group", { name: "図の見方" });
const selectBranch = (page: Page, name: string): Promise<string[]> =>
  page.getByRole("combobox", { name: "ブランチ" }).selectOption(name);
const openClasses = async (page: Page): Promise<void> => {
  await page.goto("/");
  await selectBranch(page, "feature/classes");
  await expect(box(page, "lib/animals.py#Dog")).toBeVisible();
  await settled(page);
};

const GREEN = "rgb(26, 127, 55)";
const YELLOW = "rgb(154, 103, 0)";
const RED = "rgb(207, 34, 46)";
const GRAY = "rgb(140, 149, 159)";

test("クラス図/変更したファイルから出す", async ({ page }) => {
  await openClasses(page);
  const dog = box(page, "lib/animals.py#Dog");
  await expect(dog.locator(".name")).toHaveText("Dog");
  await expect(dog.locator(".method")).toHaveText(["fetch", "bark"]);
  await expect(box(page, "src/order.ts#Order").locator(".method")).toHaveText([
    "constructor",
    "pay",
  ]);
  await expect(diagram(page).locator("g.box")).toHaveCount(9);
  await expect(diagram(page).getByText("Persist", { exact: true })).toHaveCount(0);
});

test("クラス図/変更の色", async ({ page }) => {
  await openClasses(page);
  const frame = (id: string): Locator => box(page, id).locator("rect.frame");
  await expect(frame("lib/animals.py#Puppy")).toHaveCSS("stroke", GREEN);
  await expect(frame("lib/animals.py#Dog")).toHaveCSS("stroke", YELLOW);
  await expect(frame("lib/legacy.py#Legacy")).toHaveCSS("stroke", RED);
  await expect(frame("lib/animals.py#Animal")).toHaveCSS("stroke", GRAY);
  await expect(box(page, "lib/animals.py#Dog").locator(".method")).toContainText(["fetch"]);
});

test("クラス図/継承と利用の線", async ({ page }) => {
  await openClasses(page);
  const inherits = edge(page, "lib/animals.py#Puppy", "lib/animals.py#Dog");
  await expect(inherits).toHaveAttribute("data-kind", "inherits");
  await expect(inherits).toHaveAttribute("marker-end", "url(#cd-inherits)");
  await expect(inherits).not.toHaveCSS("stroke-dasharray", /\d/);
  const uses = edge(page, "lib/animals.py#Dog", "lib/animals.py#Puppy");
  await expect(uses).toHaveAttribute("data-kind", "uses");
  await expect(uses).toHaveAttribute("marker-end", "url(#cd-uses)");
  await expect(uses).toHaveCSS("stroke-dasharray", /\d/);
  const child = await box(page, "lib/animals.py#Puppy").boundingBox();
  const parent = await box(page, "lib/animals.py#Dog").boundingBox();
  expect(child?.y ?? 0).toBeGreaterThan(parent?.y ?? 0);
});

test("クラス図/変更のないクラスを出す", async ({ page }) => {
  await openClasses(page);
  const store = box(page, "src/store.ts#Store");
  await expect(store).toBeVisible();
  await expect(store.locator("rect.frame")).toHaveCSS("stroke", GRAY);
  await expect(edge(page, "src/order.ts#Order", "src/store.ts#Store")).toHaveCount(1);
  await expect(diagram(page).locator('line.edge[data-from="src/store.ts#Store"]')).toHaveCount(0);
  await expect(diagram(page).locator('g.box[data-id^="src/persist.ts"]')).toHaveCount(0);
});

test("クラス図/PythonとTypeScript", async ({ page }) => {
  await openClasses(page);
  await expect(diagram(page).locator('g.box[data-language="python"]')).not.toHaveCount(0);
  await expect(diagram(page).locator('g.box[data-language="typescript"]')).not.toHaveCount(0);
  await expect(box(page, "src/order.ts#Payable").locator(".kind")).toHaveText("インターフェース");
  await expect(box(page, "src/order.ts#Order").locator(".kind")).toHaveCount(0);
});

test("クラス図/図の見方", async ({ page }) => {
  await openClasses(page);
  const items = ["箱", "継承の線", "利用の線", "枠の色", "メソッドの印"];
  await expect(legend(page).getByRole("button")).toHaveText(items);
  const tip = legend(page).getByRole("tooltip");
  await expect(tip).toHaveCount(0);
  await legend(page).getByRole("button", { name: "継承の線" }).hover();
  await expect(tip).toHaveText(/土台にして作られている関係/);
  await diagram(page).getByRole("heading", { name: "クラス図" }).hover();
  await expect(tip).toHaveCount(0);
  await legend(page).getByRole("button", { name: "枠の色" }).focus();
  await expect(tip).toHaveText(/緑は追加、黄は更新、赤は削除、灰色は変更のないクラス/);
  await legend(page).getByRole("button", { name: "枠の色" }).blur();
  await expect(tip).toHaveCount(0);
  for (const [name, text] of [
    ["箱", /クラスを表します/],
    ["利用の線", /部品として使っている関係/],
  ] as const) {
    await legend(page).getByRole("button", { name }).hover();
    await expect(tip).toHaveText(text);
  }
});

test("クラス図/対応していないファイル", async ({ page }) => {
  await openClasses(page);
  await expect(diagram(page).getByText("対応していない言語のファイル: 1 件")).toBeVisible();
  await expect(diagram(page).locator('g.box[data-id^="scripts/"]')).toHaveCount(0);
  await expect(diagram(page).locator('g.box[data-id^="assets/"]')).toHaveCount(0);
  await expect(diagram(page).locator('g.box[data-id^=".env"]')).toHaveCount(0);
  await expect(page.getByText("SECRET")).toHaveCount(0);
});

test("クラス図/クラスがない", async ({ page }) => {
  await page.goto("/");
  await expect(diagram(page).getByText("変更したファイルに、クラスはありません")).toBeVisible();
  await expect(diagram(page).locator("g.box")).toHaveCount(0);
  await expect(legend(page)).toHaveCount(0);
});

test("クラス図/ブランチを替える", async ({ page }) => {
  await openClasses(page);
  await selectBranch(page, "feature/docs");
  await expect(page.locator('[data-path="docs/guide.md"]')).toBeVisible();
  await expect(diagram(page).getByText("変更したファイルに、クラスはありません")).toBeVisible();
  await expect(diagram(page).locator("g.box")).toHaveCount(0);
  await selectBranch(page, "feature/classes");
  await expect(box(page, "lib/animals.py#Dog")).toBeVisible();
});

test("クラス図/記号をそのまま出す", async ({ page }) => {
  await openClasses(page);
  const item = box(page, "src/symbols.ts#注文$項目");
  await expect(item.locator(".name")).toHaveText("注文$項目");
  await expect(item.locator(".method")).toHaveText(["合計$値"]);
});
