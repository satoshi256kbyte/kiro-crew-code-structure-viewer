// docs/機能-注意キーワード.md の、危険度の順を変えるシナリオ。名前は、シナリオの id と同じにする。
import { expect, test, type Page } from "@playwright/test";
import {
  badge,
  badges,
  more,
  open,
  openOrder,
  orderToggle,
  orderIds,
  orderList,
  summaryBadges,
  summary,
} from "./helpers";

const up = (page: Page, label: string) =>
  orderList(page).getByRole("button", { name: `${label}を上へ` });
const down = (page: Page, label: string) =>
  orderList(page).getByRole("button", { name: `${label}を下へ` });

test("注意キーワード/順を変える", async ({ page }) => {
  await open(page);
  await openOrder(page);
  await expect
    .poll(async () => (await orderIds(page)).slice(0, 2))
    .toEqual(["dynamic-exec", "os-command"]);
  await expect(orderList(page).locator("> li").first()).toContainText("1");
  // 暗号・乱数(6 番目)を、先頭まで動かす
  // 1 回ごとに、描き直しを待つ(待たずに次を押すと、古い並びのまま動かして、1 回分が消える)
  for (let i = 0; i < 5; i += 1) {
    await up(page, "暗号・乱数").click();
    await expect.poll(async () => (await orderIds(page)).indexOf("crypto")).toBe(4 - i);
  }
  await expect
    .poll(async () => (await orderIds(page)).slice(0, 3))
    .toEqual(["crypto", "dynamic-exec", "os-command"]);
  // 行: 暗号・乱数が先頭。省略される 2 件は、元の順の後ろの 2 つ
  await expect(badges(page, "lib/many.py")).toHaveText(["md5 1 ▲1", "eval 1 ▲1", "os.system 1 ▲1"]);
  await expect(more(page, "lib/many.py")).toHaveText("ほか 2 件を省略");
  await more(page, "lib/many.py").click();
  await expect(badges(page, "lib/many.py")).toHaveText([
    "md5 1 ▲1",
    "eval 1 ▲1",
    "os.system 1 ▲1",
    "pickle 2 ▲2",
    "SELECT 1 ▲1",
  ]);
  // まとめ: 上位 5 つが入れ替わる
  await expect(summaryBadges(page)).toHaveText([
    "md5 1 ▲1",
    "eval 3 ▼1",
    "subprocess 4 ▲1",
    "os.system 1 ▲1",
    "pickle 2 ▲2",
  ]);
  await expect(summary(page).locator("button.keyword-more")).toHaveText("ほか 1 件を省略");
  // 説明の順位は、決めた順の位置
  await badge(page, "lib/many.py", "md5").hover();
  await expect(page.getByRole("tooltip")).toContainText("暗号・乱数(危険度 1/12)");
  await page.mouse.move(0, 0);
  await badge(page, "lib/many.py", "eval").hover();
  await expect(page.getByRole("tooltip")).toContainText("動的な実行(危険度 2/12)");
});

test("注意キーワード/キーボードで順を変える", async ({ page }) => {
  await open(page);
  await orderToggle(page).focus();
  await page.keyboard.press("Enter");
  await expect(orderList(page)).toBeVisible();
  // 先頭の「上へ」は、押せない
  await expect(up(page, "動的な実行")).toBeDisabled();
  const target = down(page, "動的な実行");
  await target.focus();
  await page.keyboard.press("Enter");
  await expect
    .poll(async () => (await orderIds(page)).slice(0, 2))
    .toEqual(["os-command", "dynamic-exec"]);
  await expect(target).toBeFocused();
  await page.keyboard.press("Space");
  await expect
    .poll(async () => (await orderIds(page)).slice(0, 3))
    .toEqual(["os-command", "deserialization", "dynamic-exec"]);
  await expect(target).toBeFocused();
  // 末尾まで動かして、押せなくなったら、フォーカスは、反対のボタンに移る
  const last = down(page, "例外処理");
  await last.focus();
  await page.keyboard.press("Enter");
  await expect(down(page, "例外処理")).toBeDisabled();
  await expect(up(page, "例外処理")).toBeFocused();
  await expect.poll(async () => (await orderIds(page)).at(-1)).toBe("exception");
});

test("注意キーワード/新しい分類は最後に足す", async ({ page }) => {
  await open(page);
  // 古い版で覚えた順(一部の分類だけ。今の版にない分類も入っている)
  await page.evaluate(() => {
    localStorage.setItem(
      "rsv.keyword-order",
      JSON.stringify(["legacy-x", "crypto", "dynamic-exec"]),
    );
  });
  await page.reload();
  await expect(summary(page)).toBeVisible();
  await openOrder(page);
  const ids = await orderIds(page);
  expect(ids.slice(0, 2)).toEqual(["crypto", "dynamic-exec"]);
  expect(ids.slice(2)).toEqual([
    "os-command",
    "deserialization",
    "sql",
    "secret",
    "network",
    "file",
    "db",
    "concurrency",
    "exception",
    "cache",
  ]);
  expect(ids).not.toContain("legacy-x");
  await expect(badges(page, "lib/many.py").first()).toHaveText("md5 1 ▲1");
});
