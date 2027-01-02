// docs/機能-注意キーワード.md の、キーワードの編集のシナリオ。名前は、シナリオの id と同じにする。
import { expect, test, type Page } from "@playwright/test";
import {
  GRAY,
  GREEN,
  RED,
  addForm,
  addKeyword,
  badge,
  badges,
  editToggle,
  more,
  open,
  openEdit,
  openOrder,
  orderIds,
  orderList,
  resetButton,
  row,
  summary,
  summaryBadges,
} from "./helpers";

const item = (page: Page, keyword: string) =>
  summary(page).locator(`li[data-keyword="${keyword}"]`);
const alert = (page: Page) => addForm(page).getByRole("alert");
const stored = (page: Page, key: string): Promise<string | null> =>
  page.evaluate((k) => localStorage.getItem(k), key);

test("注意キーワード/キーワードを足す", async ({ page }) => {
  await open(page);
  await addKeyword(page, {
    name: "subprocess.call",
    text: "subprocess.call",
    language: "Python",
    category: "OSコマンド",
  });
  await expect(badges(page, "lib/runner.py")).toHaveText([
    "eval 1 ▲1",
    "subprocess 3 ▲1",
    "subprocess.call 1 ▲1",
  ]);
  await expect(badge(page, "lib/runner.py", "subprocess.call")).toHaveCSS("color", RED);
  // まとめ: 標準の OSコマンドのあとに並ぶ
  await expect(summaryBadges(page)).toHaveText([
    "eval 3 ▼1",
    "subprocess 4 ▲1",
    "os.system 1 ▲1",
    "subprocess.call 1 ▲1",
    "pickle 2 ▲2",
  ]);
  await expect(item(page, "subprocess.call")).toContainText("自分で足した");
  await item(page, "subprocess.call")
    .getByRole("button", { name: "subprocess.callを削除" })
    .click();
  await expect(item(page, "subprocess.call")).toHaveCount(0);
  await expect(badge(page, "lib/runner.py", "subprocess.call")).toHaveCount(0);
  await expect(summaryBadges(page).nth(3)).toHaveText("pickle 2 ▲2");
});

test("注意キーワード/足したキーワードは基準にも使う", async ({ page }) => {
  await open(page);
  // 探す文字は、正規表現でなら、構文の誤りになる書き方。基準と選んだブランチに、1 つずつある
  await addKeyword(page, { name: "run", text: "subprocess.run(", language: "すべて" });
  await expect(badge(page, "lib/runner.py", "run")).toHaveText("run 1 ±0");
  await expect(badge(page, "lib/runner.py", "run")).toHaveCSS("color", GRAY);
});

test("注意キーワード/新しい分類に足す", async ({ page }) => {
  await open(page);
  await addKeyword(page, { name: "import os", text: "import os", newCategory: "移行対象" });
  await openOrder(page);
  await expect.poll(async () => (await orderIds(page)).at(-1)).toBe("x:移行対象");
  await expect(orderList(page).locator("> li").last()).toContainText("移行対象");
  // 行の上限で省略される。最後の分類なので、展開すると見える
  await expect(badges(page, "lib/many.py")).toHaveCount(3);
  await more(page, "lib/many.py").click();
  await expect(badge(page, "lib/many.py", "import os")).toHaveText("import os 1 ▲1");
  await summary(page).locator("button.keyword-more").click();
  await expect(summary(page)).toContainText("移行対象");
  // 順を変えて、先頭にする
  for (let i = 0; i < 12; i += 1) {
    await orderList(page).getByRole("button", { name: "移行対象を上へ" }).click();
    await expect.poll(async () => (await orderIds(page)).indexOf("x:移行対象")).toBe(11 - i);
  }
  await expect.poll(async () => (await orderIds(page))[0]).toBe("x:移行対象");
  await expect(badges(page, "lib/many.py").first()).toHaveText("import os 1 ▲1");
  await badge(page, "lib/many.py", "import os").hover();
  await expect(page.getByRole("tooltip")).toContainText("移行対象(危険度 1/13)");
  await expect(page.getByRole("tooltip")).toContainText("自分で足した分類");
});

test("注意キーワード/キーワードを外す", async ({ page }) => {
  await open(page);
  await openEdit(page);
  await item(page, "subprocess").getByRole("button", { name: "subprocessを外す" }).click();
  await expect(badges(page, "lib/runner.py")).toHaveText(["eval 1 ▲1"]);
  await expect(badges(page, "lib/steady.py")).toHaveCount(0);
  await expect(summary(page).locator('button[data-metric="subprocess"]')).toHaveCount(0);
  await expect(item(page, "subprocess")).toContainText("外している");
  await item(page, "subprocess").getByRole("button", { name: "subprocessを戻す" }).click();
  await expect(badge(page, "lib/runner.py", "subprocess")).toHaveText("subprocess 3 ▲1");
  await expect(badge(page, "lib/steady.py", "subprocess")).toHaveText("subprocess 1 ±0");
  await expect(item(page, "subprocess")).not.toContainText("外している");
});

test("注意キーワード/足すときの入力の確認", async ({ page }) => {
  await open(page);
  await openEdit(page);
  const form = addForm(page);
  const add = form.getByRole("button", { name: "足す", exact: true });
  const name = form.getByLabel("名前", { exact: true });
  const text = form.getByLabel("探す文字");
  await add.click();
  await expect(alert(page)).toHaveText("名前を入力してください");
  await name.fill("n1");
  await add.click();
  await expect(alert(page)).toHaveText("探す文字を入力してください");
  await name.fill("subprocess");
  await text.fill("t");
  await add.click();
  await expect(alert(page)).toHaveText("同じ名前のキーワードが、すでにあります");
  await name.fill("n1");
  await text.fill("a".repeat(101));
  await add.click();
  await expect(alert(page)).toHaveText("名前は 40 文字まで、探す文字は 100 文字までです");
  await text.fill("a\tb");
  await add.click();
  await expect(alert(page)).toHaveText("改行などの使えない文字が含まれています");
  await text.fill("ok");
  await form.getByLabel("分類", { exact: true }).selectOption({ label: "新しい分類" });
  await add.click();
  await expect(alert(page)).toHaveText("分類の名前を入力してください(30 文字まで)");
  await form.getByLabel("分類", { exact: true }).selectOption({ label: "OSコマンド" });
  // ここまでは、何も足されていない
  await expect(summary(page).locator('li[data-custom="true"]')).toHaveCount(0);
  await add.click();
  await expect(alert(page)).toHaveCount(0);
  await expect(summary(page).locator('li[data-custom="true"]')).toHaveCount(1);
  await name.fill("n2");
  await text.fill("OK");
  await add.click();
  await expect(alert(page)).toHaveText("同じ探す文字が、すでにあります");
  await expect(summary(page).locator('li[data-custom="true"]')).toHaveCount(1);
  // 50 件
  await page.evaluate(() => {
    const custom = Array.from({ length: 50 }, (_, i) => ({
      keyword: `k${String(i)}`,
      category: "os-command",
      language: "all",
      text: `zz${String(i)}`,
    }));
    localStorage.setItem("rsv.keyword-settings", JSON.stringify({ disabled: [], custom }));
  });
  await page.reload();
  await openEdit(page);
  await name.fill("k-more");
  await text.fill("zz-more");
  await add.click();
  await expect(alert(page)).toHaveText("足せるキーワードは 50 件までです");
});

test("注意キーワード/正規表現として読まない", async ({ page }) => {
  await open(page);
  await addKeyword(page, { name: "star", text: ".*" });
  await addKeyword(page, { name: "paren", text: "(a+)+$" });
  await addKeyword(page, { name: "e", text: "eval(" });
  // 「.*」「(a+)+$」という文字は、書かれていない。すべてに当たる、ということにならない
  await expect(summary(page).locator('button[data-metric="star"]')).toHaveCount(0);
  await expect(summary(page).locator('button[data-metric="paren"]')).toHaveCount(0);
  await expect(page.locator('.row button.keyword-badge[data-metric="star"]')).toHaveCount(0);
  // 記号を含む文字も、文字どおりに当たる
  await expect(badge(page, "lib/runner.py", "e")).toHaveText("e 1 ▲1");
  await expect(row(page, "lib/runner.py")).toBeVisible();
});

test("注意キーワード/大文字と小文字を区別しない", async ({ page }) => {
  await open(page, "feature/keywords-case", "lib/mixed.py");
  // 基準は小文字だけ。選んだブランチは、混ざっている(足したキーワードは、OSコマンドの分類なので、SQL より前)
  await expect(badges(page, "lib/mixed.py")).toHaveText(["eval 3 ▲2", "SELECT 2 ▲1"]);
  await addKeyword(page, { name: "print", text: "PRINT(", language: "Python" });
  await expect(badges(page, "lib/mixed.py")).toHaveText(["eval 3 ▲2", "print 2 ▲2", "SELECT 2 ▲1"]);
});

test("注意キーワード/区別しないことを画面に出す", async ({ page }) => {
  await open(page);
  await openEdit(page);
  const form = addForm(page);
  const help = form.locator(".keyword-help");
  await expect(help).toBeVisible();
  await expect(help).toContainText(
    "大文字と小文字は区別しません(例: SELECT、select、Select は、同じに数えます)。",
  );
  await expect(help).toContainText("そのままの文字として探します(正規表現ではありません");
  await expect(help).toContainText("コメントや文字列の中の当たりも数えます");
  // 入力欄と、結びついている
  const id = await help.getAttribute("id");
  expect(id).not.toBeNull();
  await expect(form.getByLabel("探す文字")).toHaveAttribute("aria-describedby", id ?? "");
});

test("注意キーワード/変えたものを覚える", async ({ page }) => {
  await open(page);
  await openOrder(page);
  await orderList(page).getByRole("button", { name: "暗号・乱数を上へ" }).click();
  await addKeyword(page, { name: "subprocess.call", text: "subprocess.call", language: "Python" });
  await item(page, "subprocess").getByRole("button", { name: "subprocessを外す" }).click();
  const requests: string[] = [];
  page.on("request", (r) => {
    requests.push(`${r.method()} ${new URL(r.url()).pathname}`);
  });
  await page.reload();
  await expect(summary(page)).toBeVisible();
  await openOrder(page);
  await expect
    .poll(async () => (await orderIds(page)).slice(3, 6))
    .toEqual(["sql", "crypto", "secret"]);
  await openEdit(page);
  await expect(item(page, "subprocess")).toContainText("外している");
  await expect(item(page, "subprocess.call")).toContainText("自分で足した");
  await expect(badges(page, "lib/runner.py").first()).toHaveText("eval 1 ▲1");
  await expect(badge(page, "lib/runner.py", "subprocess")).toHaveCount(0);
  await expect(badge(page, "lib/runner.py", "subprocess.call")).toHaveText("subprocess.call 1 ▲1");
  // 別のブランチを選んでも、同じ
  await page.goto("/?ref=feature/nokeywords");
  await expect(summary(page)).toBeVisible();
  expect(JSON.parse((await stored(page, "rsv.keyword-settings")) ?? "{}")).toMatchObject({
    disabled: ["subprocess"],
    custom: [{ keyword: "subprocess.call" }],
  });
  // 書くのは、ブラウザだけ。サーバーへの要求は、読む API(GET と、読むだけの POST)だけ
  for (const r of requests) {
    expect(["GET", "POST"]).toContain(r.split(" ")[0]);
    if (r.startsWith("POST")) expect(r).toBe("POST /api/keywords");
  }
});

test("注意キーワード/初期に戻す", async ({ page }) => {
  await open(page);
  await expect(resetButton(page)).toBeDisabled();
  await openOrder(page);
  await orderList(page).getByRole("button", { name: "暗号・乱数を上へ" }).click();
  await addKeyword(page, { name: "subprocess.call", text: "subprocess.call", language: "Python" });
  await item(page, "subprocess").getByRole("button", { name: "subprocessを外す" }).click();
  await expect(resetButton(page)).toBeEnabled();
  await resetButton(page).click();
  const dialog = page.getByRole("alertdialog", { name: "初期に戻す" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("危険度の順の変更");
  await expect(dialog).toContainText("足したキーワード 1 件");
  await expect(dialog).toContainText("外したキーワード 1 件");
  await expect(dialog).toContainText("取り消しはできません");
  // やめる: 何も変わらない
  await dialog.getByRole("button", { name: "やめる" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(badge(page, "lib/runner.py", "subprocess")).toHaveCount(0);
  await expect(badge(page, "lib/runner.py", "subprocess.call")).toHaveCount(1);
  await expect.poll(async () => (await orderIds(page))[4]).toBe("crypto");
  // はい: 順と一覧の、両方が、初期に戻る
  await resetButton(page).click();
  await page.getByRole("button", { name: "はい、初期に戻す" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect.poll(async () => (await orderIds(page))[0]).toBe("dynamic-exec");
  await expect(badges(page, "lib/runner.py")).toHaveText(["eval 1 ▲1", "subprocess 3 ▲1"]);
  await expect(item(page, "subprocess.call")).toHaveCount(0);
  await expect(resetButton(page)).toBeDisabled();
  expect(await stored(page, "rsv.keyword-order")).toBeNull();
  expect(await stored(page, "rsv.keyword-settings")).toBeNull();
  await page.reload();
  await expect(badges(page, "lib/runner.py")).toHaveText(["eval 1 ▲1", "subprocess 3 ▲1"]);
  await expect(editToggle(page)).toBeVisible();
  await expect(badge(page, "lib/steady.py", "subprocess")).toHaveCSS("color", GRAY);
  await expect(badge(page, "src/loader.ts", "eval")).toHaveCSS("color", GREEN);
});
