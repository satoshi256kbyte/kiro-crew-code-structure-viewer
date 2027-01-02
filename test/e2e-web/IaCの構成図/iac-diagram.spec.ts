// docs/機能-IaCの構成図.md のシナリオ。名前は、シナリオの id と同じにする。
// 対象は、test/fixtures/iac.ts が作る、小さなリポジトリ(feature/iac、feature/iac-narrow、基準は main)。
import { expect, test, type Locator, type Page } from "@playwright/test";
import { settled } from "../settled";

const view = (page: Page): Locator => page.getByRole("region", { name: "構成図" });
const box = (page: Page, id: string): Locator => view(page).locator(`g.box[data-id="${id}"]`);
const frame = (page: Page, id: string): Locator => box(page, id).locator("rect.frame");
const mark = (page: Page, id: string, category: string): Locator =>
  box(page, id).locator(`g.iac-mark[data-category="${category}"]`);
const details = (page: Page): Locator => page.getByRole("region", { name: "変更の中身" });
const legend = (page: Page): Locator => view(page).getByRole("group", { name: "図の見方" });
const selectBranch = (page: Page, name: string): Promise<string[]> =>
  page.getByRole("combobox", { name: "ブランチ" }).selectOption(name);

const openIac = async (page: Page, branch = "feature/iac"): Promise<void> => {
  await page.goto("/");
  await selectBranch(page, branch);
  await page.getByRole("tab", { name: "構成図" }).click();
  await expect(view(page).locator("g.box").first()).toBeVisible();
  await settled(page);
};

const GREEN = "rgb(26, 127, 55)";
const YELLOW = "rgb(154, 103, 0)";
const RED = "rgb(207, 34, 46)";
const GRAY = "rgb(140, 149, 159)";
const RED_BACKGROUND = "rgb(255, 235, 233)";

const WEB = "infra/aws_security_group.web";
const APP = "infra/aws_iam_policy.app";

test("IaCの構成図/変更したファイルから出す", async ({ page }) => {
  await page.goto("/");
  await selectBranch(page, "feature/iac");
  // 「構成図」のタブは、「クラス図」の隣。初めは、クラス図
  const tabs = page.getByRole("tablist", { name: "図の種類" }).getByRole("tab");
  await expect(tabs).toHaveText(["クラス図", "構成図"]);
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  await tabs.nth(1).click();
  await expect(box(page, WEB)).toBeVisible();
  await settled(page);
  await expect(box(page, WEB).locator(".kind")).toHaveText("aws_security_group");
  await expect(box(page, WEB).locator(".name")).toHaveText("web");
  await expect(view(page).locator("g.box")).toHaveCount(17);
  // 変更のないファイル(extra.tf)のリソースは、指されているものだけ
  await expect(box(page, "infra/aws_kms_key.k")).toBeVisible();
  await expect(box(page, "infra/aws_sns_topic.unrelated")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "クラス図" })).toHaveCount(0);
});

test("IaCの構成図/変更の色", async ({ page }) => {
  await openIac(page);
  await expect(frame(page, "infra/aws_db_instance.db")).toHaveCSS("stroke", YELLOW);
  await expect(frame(page, "infra/aws_instance.web")).toHaveCSS("stroke", GREEN);
  await expect(frame(page, "infra/aws_instance.old")).toHaveCSS("stroke", RED);
  await expect(frame(page, "infra/aws_vpc.main")).toHaveCSS("stroke", GRAY);
  // コメントだけを変えた経路表は、更新にならない
  await expect(box(page, "infra/aws_route_table.public")).toHaveAttribute(
    "data-status",
    "unchanged",
  );
  await expect(frame(page, "infra/aws_route_table.public")).toHaveCSS("stroke", GRAY);
  // .tf.json の形も読む
  await expect(box(page, "infra/aws_sns_topic.legacy")).toHaveAttribute("data-status", "added");
});

test("IaCの構成図/参照の線", async ({ page }) => {
  await openIac(page);
  const edge = view(page).locator(
    'line.edge[data-from="infra/aws_instance.web"][data-to="infra/aws_subnet.a"]',
  );
  await expect(edge).toHaveCount(1);
  await expect(edge).toHaveAttribute("marker-end", "url(#iac-uses)");
  await expect(edge).toHaveCSS("stroke-dasharray", /\d/);
  const user = await box(page, "infra/aws_instance.web").boundingBox();
  const used = await box(page, "infra/aws_subnet.a").boundingBox();
  expect(user?.y ?? 0).toBeLessThan(used?.y ?? 0);
  // 変更のないファイルのリソースへも、線が引かれる
  await expect(
    view(page).locator(
      'line.edge[data-from="infra/aws_s3_bucket.marks"][data-to="infra/aws_kms_key.k"]',
    ),
  ).toHaveCount(1);
});

test("IaCの構成図/変更の中身", async ({ page }) => {
  await openIac(page);
  await expect(details(page)).toHaveCount(0);
  await box(page, WEB).click();
  const row = details(page).locator('tr[data-name="ingress[0].cidr_blocks"]');
  await expect(row.locator(".before")).toHaveText('["10.0.0.0/8"]');
  await expect(row.locator(".after")).toHaveText('["0.0.0.0/0"]');
  // もう一度押すと、閉じる
  await box(page, WEB).click();
  await expect(details(page)).toHaveCount(0);
  // 別の箱を押すと、替わる。秘密らしい設定は、値を伏せる
  await box(page, WEB).click();
  await box(page, "infra/aws_db_instance.db").click();
  await expect(details(page).getByRole("heading")).toHaveText("aws_db_instance.db");
  await expect(details(page).locator('tr[data-name="password"]')).toContainText("値を伏せています");
  await expect(page.getByText("secret1")).toHaveCount(0);
  await expect(page.getByText("secret2")).toHaveCount(0);
  // キーボードでも開ける
  await box(page, APP).focus();
  await page.keyboard.press("Enter");
  await expect(details(page).getByRole("heading")).toHaveText("aws_iam_policy.app");
});

test("IaCの構成図/権限が広がった", async ({ page }) => {
  await openIac(page);
  await expect(box(page, APP)).toHaveAttribute("data-risk", "widened");
  await expect(frame(page, APP)).toHaveCSS("stroke", RED);
  await expect(frame(page, APP)).toHaveCSS("fill", RED_BACKGROUND);
  await expect(mark(page, APP, "permission")).toBeVisible();
  await expect(mark(page, APP, "permission")).toHaveText("🔒");
  await expect(mark(page, APP, "network")).toHaveCount(0);
  await expect(view(page).getByRole("alert").filter({ hasText: "権限が広がった所が" })).toHaveText(
    "権限が広がった所が 1 件あります",
  );
  const tip = view(page).getByRole("tooltip");
  await expect(tip).toHaveCount(0);
  await mark(page, APP, "permission").hover();
  await expect(tip).toContainText("権限が広がっています");
  await expect(tip).toContainText("s3 のすべての操作(s3:*)を許す決めが増えた");
  await view(page).getByRole("heading", { name: "構成図" }).hover();
  await expect(tip).toHaveCount(0);
});

test("IaCの構成図/通信経路が開いた", async ({ page }) => {
  await openIac(page);
  await expect(box(page, WEB)).toHaveAttribute("data-risk", "widened");
  await expect(frame(page, WEB)).toHaveCSS("stroke", RED);
  await expect(frame(page, WEB)).toHaveCSS("fill", RED_BACKGROUND);
  await expect(mark(page, WEB, "network")).toHaveText("🌐");
  await expect(mark(page, WEB, "permission")).toHaveCount(0);
  await expect(view(page).getByRole("alert").filter({ hasText: "通信経路が" })).toHaveText(
    "通信経路が開いた所が 1 件あります",
  );
  await mark(page, WEB, "network").focus();
  await expect(view(page).getByRole("tooltip")).toContainText(
    "全世界(0.0.0.0/0)から、tcp の 22 番のポートへ入れる決めが増えた",
  );
  // 変更のないリソース(443 が開いたままの open)には、印が付かない
  await expect(box(page, "infra/aws_security_group.open").locator("g.iac-mark")).toHaveCount(0);
});

test("IaCの構成図/狭まった所", async ({ page }) => {
  await openIac(page, "feature/iac-narrow");
  const wide = "infra/aws_iam_policy.wide";
  const open = "infra/aws_security_group.open";
  await expect(mark(page, wide, "permission")).toHaveAttribute("data-tone", "yellow");
  await expect(mark(page, open, "network")).toHaveAttribute("data-tone", "green");
  await expect(box(page, wide)).not.toHaveAttribute("data-risk", "widened");
  await expect(frame(page, wide)).toHaveCSS("stroke", YELLOW);
  await expect(frame(page, open)).toHaveCSS("stroke", YELLOW);
  await expect(view(page).locator(".iac-banner")).toHaveCount(0);
  await mark(page, open, "network").hover();
  await expect(view(page).getByRole("tooltip")).toContainText("通信の道が閉じています");
});

test("IaCの構成図/権限と通信経路だけ強調", async ({ page }) => {
  await openIac(page);
  const only = view(page).getByRole("checkbox", { name: "権限・通信経路の変化だけ強調" });
  await expect(only).not.toBeChecked();
  await expect(view(page).locator('g.box[data-dim="true"]')).toHaveCount(0);
  await only.check();
  await expect(box(page, WEB)).not.toHaveAttribute("data-dim", "true");
  await expect(box(page, APP)).not.toHaveAttribute("data-dim", "true");
  await expect(box(page, "infra/aws_vpc.main")).toHaveAttribute("data-dim", "true");
  await expect(box(page, "infra/aws_vpc.main")).toHaveCSS("opacity", "0.25");
  await expect(box(page, WEB)).toHaveCSS("opacity", "1");
  await expect(view(page).locator('g.box[data-dim="true"]')).toHaveCount(15);
  await only.uncheck();
  await expect(view(page).locator('g.box[data-dim="true"]')).toHaveCount(0);
  await expect(box(page, "infra/aws_vpc.main")).toHaveCSS("opacity", "1");
});

test("IaCの構成図/図の見方", async ({ page }) => {
  await openIac(page);
  const items = ["箱", "線", "枠の色", "🔒 権限", "🌐 通信経路", "赤い背景"];
  await expect(legend(page).getByRole("button")).toHaveText(items);
  const tip = legend(page).getByRole("tooltip");
  await expect(tip).toHaveCount(0);
  await legend(page).getByRole("button", { name: "線" }).hover();
  await expect(tip).toHaveText(
    "あるものが、別のものを使っている関係です。使う側から使われる側へ、矢印で引かれます。",
  );
  await view(page).getByRole("heading", { name: "構成図" }).hover();
  await expect(tip).toHaveCount(0);
  await legend(page).getByRole("button", { name: "赤い背景" }).focus();
  await expect(tip).toHaveText(/権限が広がった、または通信の道が開いたものです/);
  await legend(page).getByRole("button", { name: "赤い背景" }).blur();
  await expect(tip).toHaveCount(0);
  for (const [name, text] of [
    ["箱", /作られるもの/],
    ["枠の色", /緑は追加、黄は更新、赤は削除、灰色は変更のないものです/],
    ["🔒 権限", /だれが何をしてよいかの決め/],
    ["🌐 通信経路", /どこからどこへ通信できるかの決め/],
  ] as const) {
    await legend(page).getByRole("button", { name }).hover();
    await expect(tip).toHaveText(text);
  }
});

test("IaCの構成図/モジュール", async ({ page }) => {
  await openIac(page);
  const module = box(page, "infra/module.net");
  await expect(module.locator(".kind")).toHaveText("module");
  await expect(module.locator(".name")).toHaveText("net");
  await expect(module.locator(".memo")).toHaveText("./modules/net");
  // モジュールの中のリソースは、出ない
  await expect(view(page).locator('g.box[data-id*="modules/net"]')).toHaveCount(0);
  await expect(box(page, "infra/aws_vpc.inner")).toHaveCount(0);
});

test("IaCの構成図/読み切れないもの", async ({ page }) => {
  await openIac(page);
  await expect(box(page, "infra/aws_instance.web").locator(".memo")).toHaveText("×2");
  await expect(box(page, "infra/aws_s3_bucket.news").locator(".memo")).toContainText(
    "展開していません",
  );
  await expect(box(page, "infra/aws_security_group.dyn").locator(".memo")).toHaveText(
    "動的ブロック未読",
  );
  await expect(view(page).getByText("読み切れていないリソース: 2 件")).toBeVisible();
  await expect(view(page).getByText("データ: 1 件は、箱にしていません")).toBeVisible();
  await box(page, "infra/aws_security_group.dyn").click();
  await expect(details(page)).toContainText("動的なブロックは、読んでいません");
});

test("IaCの構成図/秘密を含みうるファイル", async ({ page }) => {
  await openIac(page);
  await expect(
    view(page).getByText("秘密を含みうるファイルは、読んでいません: 2 件"),
  ).toBeVisible();
  await expect(page.getByText("from-tfvars")).toHaveCount(0);
  await expect(view(page).locator('g.box[data-id*="tfvars"]')).toHaveCount(0);
});

test("IaCの構成図/Terraformがない", async ({ page }) => {
  await openIac(page);
  await selectBranch(page, "feature/docs");
  await expect(view(page).getByText("変更したファイルに、Terraform はありません")).toBeVisible();
  await expect(view(page).locator("g.box")).toHaveCount(0);
  await expect(legend(page)).toHaveCount(0);
});

test("IaCの構成図/ブランチを替える", async ({ page }) => {
  await openIac(page);
  await expect(box(page, WEB)).toBeVisible();
  await selectBranch(page, "feature/iac-narrow");
  await expect(box(page, "infra/aws_iam_policy.wide")).toBeVisible();
  await expect(box(page, WEB)).toHaveCount(0);
  await expect(view(page).locator(".iac-banner")).toHaveCount(0);
  await selectBranch(page, "feature/iac");
  await expect(box(page, WEB)).toBeVisible();
});

test("IaCの構成図/記号をそのまま出す", async ({ page }) => {
  await openIac(page);
  await box(page, "infra/aws_s3_bucket.marks").click();
  await expect(details(page).locator('tr[data-name="bucket"] .after')).toHaveText("<b>&amp;日本語");
  await expect(view(page).locator("b")).toHaveCount(0);
});
