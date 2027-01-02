// docs/機能-CloudFormationとCDKの構成図.md のシナリオ。名前は、シナリオの id と同じにする。
// 対象は、test/fixtures/iac-cfn.ts が作る、小さなリポジトリ(feature/cfn、feature/cdk、feature/iac-multi、feature/cdk-none、feature/cdk-nobase)。
import { expect, test, type Locator, type Page } from "@playwright/test";
import { settled } from "../settled";

const view = (page: Page): Locator => page.getByRole("region", { name: "構成図" });
const box = (page: Page, id: string): Locator => view(page).locator(`g.box[data-id="${id}"]`);
const frame = (page: Page, id: string): Locator => box(page, id).locator("rect.frame");
const mark = (page: Page, id: string, category: string): Locator =>
  box(page, id).locator(`g.iac-mark[data-category="${category}"]`);
const banner = (page: Page, kind: string): Locator =>
  view(page).locator(`p.iac-banner[data-kind="${kind}"]`);

const open = async (page: Page, branch: string): Promise<void> => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "ブランチ" }).selectOption(branch);
  await page.getByRole("tab", { name: "構成図" }).click();
  await expect(view(page).getByRole("heading", { name: "構成図" })).toBeVisible();
  await settled(page);
};

const GREEN = "rgb(26, 127, 55)";
const YELLOW = "rgb(154, 103, 0)";
const RED = "rgb(207, 34, 46)";
const GRAY = "rgb(140, 149, 159)";
const RED_BACKGROUND = "rgb(255, 235, 233)";
const STACK = "cfn/stack.yaml";

test("CloudFormationとCDKの構成図/テンプレートを中身で見つける", async ({ page }) => {
  await open(page, "feature/cfn");
  await expect(box(page, `${STACK}:WebSg`)).toBeVisible();
  await settled(page);
  await expect(box(page, `${STACK}:WebSg`).locator(".kind")).toHaveText("AWS::EC2::SecurityGroup");
  await expect(box(page, `${STACK}:WebSg`).locator(".name")).toHaveText("WebSg");
  // YAML の短い書き方、JSON のテンプレートの、どちらも読む
  await expect(box(page, "cfn/legacy.json:OldQueue")).toBeVisible();
  // テンプレートでない YAML と JSON は、出ない。形式が 1 つなので、切り替えもない
  await expect(view(page).locator('g.box[data-id^="cfn/settings.yaml"]')).toHaveCount(0);
  await expect(view(page).locator('g.box[data-id^="cfn/data.json"]')).toHaveCount(0);
  await expect(view(page).getByRole("radiogroup", { name: "形式" })).toHaveCount(0);
  // 記号は、書かれたとおりの文字で出る
  await box(page, `${STACK}:Topic`).click();
  await expect(view(page).getByRole("region", { name: "変更の中身" })).toContainText(
    "<b>&amp;日本語",
  );
});

test("CloudFormationとCDKの構成図/変更の色と線", async ({ page }) => {
  await open(page, "feature/cfn");
  await expect(frame(page, `${STACK}:Queue`)).toHaveCSS("stroke", YELLOW);
  await expect(frame(page, `${STACK}:Topic`)).toHaveCSS("stroke", GREEN);
  await expect(frame(page, "cfn/legacy.json:OldQueue")).toHaveCSS("stroke", RED);
  await expect(frame(page, `${STACK}:Vpc`)).toHaveCSS("stroke", GRAY);
  const edge = view(page).locator(`line.edge[data-from="${STACK}:Subnet"][data-to="${STACK}:Vpc"]`);
  await expect(edge).toHaveCount(1);
  await expect(edge).toHaveAttribute("marker-end", "url(#iac-uses)");
  await expect(
    view(page).locator(`line.edge[data-from="${STACK}:Topic"][data-to="${STACK}:Queue"]`),
  ).toHaveCount(1);
});

test("CloudFormationとCDKの構成図/権限が広がった", async ({ page }) => {
  await open(page, "feature/cfn");
  await expect(box(page, `${STACK}:AppPolicy`)).toHaveAttribute("data-risk", "widened");
  await expect(frame(page, `${STACK}:AppPolicy`)).toHaveCSS("fill", RED_BACKGROUND);
  await expect(mark(page, `${STACK}:AppPolicy`, "permission")).toHaveAttribute("data-tone", "red");
  await expect(banner(page, "permission")).toHaveText("権限が広がった所が 1 件あります");
});

test("CloudFormationとCDKの構成図/通信経路が開いた", async ({ page }) => {
  await open(page, "feature/cfn");
  await expect(box(page, `${STACK}:WebSg`)).toHaveAttribute("data-risk", "widened");
  await expect(frame(page, `${STACK}:WebSg`)).toHaveCSS("fill", RED_BACKGROUND);
  await expect(mark(page, `${STACK}:WebSg`, "network")).toHaveAttribute("data-tone", "red");
  await expect(banner(page, "network")).toHaveText("通信経路が開いた所が 1 件あります");
  await mark(page, `${STACK}:WebSg`, "network").hover();
  await expect(page.getByRole("tooltip")).toContainText("22 番のポート");
});

test("CloudFormationとCDKの構成図/読み切れないもの", async ({ page }) => {
  await open(page, "feature/cfn");
  // 入れ子のスタックは、1 つの箱で、元の場所が添えられる
  const inner = box(page, "cfn/nested.yaml:Inner");
  await expect(inner.locator(".memo")).toContainText("https://example.com/inner.yaml");
  // 決まらない条件、取り込みは、断りが付く
  await expect(box(page, "cfn/nested.yaml:ProdOnly").locator(".memo")).toContainText("未解決");
  await expect(box(page, "cfn/nested.yaml:Imported").locator(".memo")).toContainText("未解決");
  // Transform を使うテンプレートは、断りが付く
  await expect(box(page, "cfn/macro.yaml:Fn").locator(".memo")).toContainText("変換あり");
  await expect(view(page)).toContainText("読み切れていないリソース: 3 件");
  // 巨大な YAML は、読まない
  await expect(view(page)).toContainText("読めないファイル: 1 件");
});

test("CloudFormationとCDKの構成図/形式を切り替える", async ({ page }) => {
  await open(page, "feature/iac-multi");
  const group = view(page).getByRole("radiogroup", { name: "形式" });
  await expect(group.getByRole("radio")).toHaveCount(3);
  await expect(group.locator("label")).toHaveText(["Terraform", "CloudFormation", "CDK"]);
  await expect(group.getByRole("radio", { name: "Terraform" })).toBeChecked();
  await expect(banner(page, "permission")).toHaveText("権限が広がった所が 1 件あります");
  await expect(mark(page, "infra/aws_s3_bucket.pub", "permission")).toBeVisible();

  await group.getByRole("radio", { name: "CloudFormation" }).check();
  await expect(box(page, `${STACK}:AppPolicy`)).toBeVisible();
  await settled(page);
  await expect(mark(page, `${STACK}:AppPolicy`, "permission")).toHaveAttribute("data-tone", "red");
  await expect(banner(page, "permission")).toHaveText("権限が広がった所が 1 件あります");
  await expect(group.getByRole("radio", { name: "CloudFormation" })).toBeChecked();

  await group.getByRole("radio", { name: "CDK" }).check();
  const role = "cdk/cdk.out/ChatStack.template.json:ChatFunctionServiceRole1A2B";
  await expect(box(page, role)).toBeVisible();
  await settled(page);
  await expect(mark(page, role, "permission")).toHaveAttribute("data-tone", "red");
  await expect(banner(page, "permission")).toHaveText("権限が広がった所が 1 件あります");
  // 「図の見方」と、チェックは、どの形式でも使える
  await expect(view(page).getByRole("group", { name: "図の見方" })).toBeVisible();
  await view(page).getByLabel("権限・通信経路の変化だけ強調").check();
  await expect(box(page, "cdk/cdk.out/ChatStack.template.json:UploadsBucket5E6F")).toHaveAttribute(
    "data-dim",
    "true",
  );
  // ブランチを替えると、初めに戻る
  await page.getByRole("combobox", { name: "ブランチ" }).selectOption("feature/cfn");
  await settled(page);
  await expect(view(page).getByRole("radiogroup", { name: "形式" })).toHaveCount(0);
});

test("CloudFormationとCDKの構成図/CDKの構成", async ({ page }) => {
  await open(page, "feature/cdk");
  const file = "cdk/cdk.out/ChatStack.template.json";
  const role = `${file}:ChatFunctionServiceRole1A2B`;
  // 長い名前は、後ろを出す。全体は、箱の説明に出る
  await expect(box(page, role).locator(".name")).toHaveText("…tack/ChatFunction/ServiceRole");
  await expect(box(page, role).locator("title")).toContainText(
    "ChatStack/ChatFunction/ServiceRole",
  );
  await expect(box(page, `${file}:ChatFunction3C4D`).locator(".name")).toHaveText(
    "ChatStack/ChatFunction",
  );
  await expect(frame(page, role)).toHaveCSS("fill", RED_BACKGROUND);
  await expect(mark(page, role, "permission")).toBeVisible();
  await expect(frame(page, `${file}:JobsQueue7A8B`)).toHaveCSS("stroke", GREEN);
  await expect(frame(page, `${file}:AuditTopic9C0D`)).toHaveCSS("stroke", RED);
  await expect(frame(page, `${file}:UploadsBucket5E6F`)).toHaveCSS("stroke", GRAY);
  await expect(
    view(page).locator(`line.edge[data-from="${file}:ChatFunction3C4D"][data-to="${role}"]`),
  ).toHaveCount(1);
});

test("CloudFormationとCDKの構成図/cdkoutがない", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "feature/cdk-none");
  const guide = view(page).getByRole("region", { name: "cdk.out の案内" });
  await expect(guide).toContainText(
    "cdk synth を実行して cdk.out を作ってください。Sabun-miru は自動では実行しません",
  );
  await expect(guide.locator("code.iac-command")).toHaveText("cd 'api' && cdk synth");
  await guide.getByRole("button", { name: "コピー" }).click();
  await expect(guide.getByRole("status")).toHaveText("コピーしました");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("cd 'api' && cdk synth");
  // 図は出ない。実行のボタンもない
  await expect(view(page).locator("g.box")).toHaveCount(0);
  await expect(view(page).getByRole("button", { name: /synth を実行/ })).toHaveCount(0);
});

test("CloudFormationとCDKの構成図/基準にcdkoutがない", async ({ page }) => {
  await open(page, "feature/cdk-nobase");
  await expect(box(page, "stack2/cdk.out/Other.template.json:JobsQueue7A8B")).toBeVisible();
  await expect(view(page)).toContainText("基準の cdk.out がないので、差は比べていません");
  const boxes = view(page).locator("g.box");
  for (const status of await boxes.evaluateAll((els) =>
    els.map((e) => e.getAttribute("data-status")),
  )) {
    expect(status).toBe("unchanged");
  }
  await expect(view(page).locator("p.iac-banner")).toHaveCount(0);
  await expect(view(page).locator("g.iac-mark")).toHaveCount(0);
});
