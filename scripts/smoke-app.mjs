// Kiro Crew の App のフォルダー(pnpm run app:package の dist-app/sabun-miru)の、煙の確かめ。依存なし(素の Node だけ)。
// 1. フォルダーの中身が、決めたファイルだけ(package.json と node_modules がない: ゲートウェイが npm install をしない)
// 2. app.json が、App Kit の決まり(manifest-reference.md)の、この App が使う部分に合う
// 3. 画面の束が、外の import を持たない(React は、ダッシュボードの window.__kirocrew_modules から取る)
// 4. バックエンドを、ゲートウェイと同じ環境変数で起動し、/health(署名なし)、署名なしの 401、署名つきの要求(作業ツリー、wasm の解析)を通す
// 使い方: node scripts/smoke-app.mjs [dist-app/sabun-miru]。失敗は、終了コード 1。
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash, createHmac, randomBytes } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";

const app = resolve(process.argv[2] ?? "dist-app/sabun-miru");
const list = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? list(join(dir, e.name)) : [relative(app, join(dir, e.name))],
  );

// 1
assert.deepEqual(list(app).sort(), [
  "README.md",
  "app.json",
  "backend/sabun-miru-app.mjs",
  "ui/index.mjs",
]);

// 2
const m = JSON.parse(readFileSync(join(app, "app.json"), "utf8"));
assert.match(m.name, /^[a-z][a-z0-9-]*$/);
assert.equal(m.name, "sabun-miru");
assert.match(m.version, /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/);
for (const key of ["displayName", "description"]) assert.equal(typeof m[key], "string");
assert.equal(m.ui.entry, "index.mjs");
assert.equal(m.contributes.panelTabs.length, 1);
const tab = m.contributes.panelTabs[0];
assert.match(tab.id, /^[a-z][a-z0-9_-]{0,63}$/);
assert.equal(tab.entry, "index.mjs", "entry は ui/ からの相対");
assert.equal(m.backend.type, "node");
assert.equal(m.backend.entryPoint, "backend/sabun-miru-app.mjs");
assert.equal(m.backend.healthCheck, "/health");
// 権限は、チャットの作業フォルダーを読むための 1 つだけ
assert.deepEqual(m.permissions, { api: ["/api/chat/slots"] });

// 3
const ui = readFileSync(join(app, "ui", "index.mjs"), "utf8");
assert.ok(!/(^|[;\n])\s*import\s*[\w{*"']/.test(ui), "画面の束に import がある");
assert.ok(ui.includes("__kirocrew_modules"));
assert.ok(
  !/<script[^>]+src=|https?:\/\/(?!sabun-miru\.invalid)[a-z]/i.test(
    ui.replace(/http:\/\/www\.w3\.org\/[^"']*/g, ""),
  ),
  "外への参照がある",
);

// 4
const dir = realpathSync(mkdtempSync(join(tmpdir(), "sabun-miru-app-smoke-")));
const git = (cwd, ...args) =>
  execFileSync(
    "git",
    [
      "-c",
      "user.name=smoke",
      "-c",
      "user.email=smoke@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd, stdio: "pipe" },
  );
const port = await new Promise((ok) => {
  const s = createServer();
  s.listen(0, "127.0.0.1", () => {
    const p = s.address().port;
    s.close(() => ok(p));
  });
});
const secret = randomBytes(16).toString("hex");
let child;
try {
  const work = join(dir, "work");
  const repo = join(work, "repo");
  mkdirSync(repo, { recursive: true });
  git(repo, "init", "-q", "-b", "main");
  writeFileSync(join(repo, "a.py"), "class A:\n    pass\n");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "init");
  git(repo, "checkout", "-q", "-b", "feature/x");
  writeFileSync(join(repo, "b.py"), "class B(A):\n    def f(self):\n        return 1\n");
  writeFileSync(
    join(repo, "stack.yaml"),
    "Resources:\n  Smoke:\n    Type: AWS::S3::Bucket\n    Properties:\n      AccessControl: PublicRead\n      BucketName: !Sub smoke-${AWS::AccountId}\n",
  );
  writeFileSync(
    join(repo, "main.tf"),
    'resource "aws_s3_bucket" "smoke" {\n  acl = "public-read"\n}\n',
  );
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "b");
  git(repo, "checkout", "-q", "main");
  const wt = join(work, "wt");
  git(repo, "worktree", "add", "-q", wt, "feature/x");
  const home = join(dir, "kc-home");
  mkdirSync(join(home, "apps", "sabun-miru", "data"), { recursive: true });
  writeFileSync(
    join(home, "apps", "sabun-miru", "data", "settings.json"),
    JSON.stringify({ allowedRoots: [work] }),
  );

  child = spawn(process.execPath, [join(app, "backend", "sabun-miru-app.mjs")], {
    cwd: app,
    env: {
      PATH: process.env.PATH ?? "",
      PORT: String(port),
      HOST: "127.0.0.1",
      KIROCREW_APP_NAME: "sabun-miru",
      KIROCREW_HOME: home,
      KIROCREW_PROXY_SECRET: secret,
      KIROCREW_SPAWNED: "1",
      HOME: "/nonexistent-home",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (c) => (stderr += c));
  const origin = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 100 && !up; i += 1) {
    try {
      const r = await fetch(`${origin}/health`);
      up = r.ok && (await r.json()).status === "ok";
    } catch {
      await new Promise((ok) => setTimeout(ok, 100));
    }
  }
  assert.ok(up, `バックエンドが起動しない: ${stderr}`);

  const signed = async (method, target, body) => {
    const raw = body === undefined ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
    const nonce = randomBytes(16).toString("hex");
    const ts = Math.floor(Date.now() / 1000);
    const hash = createHash("sha256").update(raw).digest("hex");
    const mac = createHmac("sha256", secret)
      .update(`v2:${ts}:${nonce}:${method}:${target}:${hash}`)
      .digest("hex");
    const r = await fetch(`${origin}${target}`, {
      method,
      headers: { "x-kirocrew-proxy-v2": `${ts}:${mac}`, "x-kirocrew-proxy-nonce": nonce },
      ...(body === undefined ? {} : { body: raw }),
    });
    return { status: r.status, json: await r.json() };
  };
  const q = (path, params) => `${path}?${new URLSearchParams(params)}`;

  assert.equal((await fetch(`${origin}${q("/api/resolve", { repo: wt })}`)).status, 401);
  const resolved = await signed("GET", q("/api/resolve", { repo: wt }));
  assert.equal(resolved.status, 200);
  assert.deepEqual(
    { kind: resolved.json.kind, ref: resolved.json.ref, base: resolved.json.base },
    { kind: "linked", ref: "feature/x", base: "main" },
  );
  const diagram = await signed("GET", q("/api/class-diagram", { repo: wt, ref: "feature/x" }));
  assert.equal(diagram.status, 200);
  assert.ok(JSON.stringify(diagram.json).includes('"B"'), "クラス B(wasm が束から読めること)");
  // IaC の構成図(HCL の文法の wasm が、束から読めること)
  const iac = await signed("GET", q("/api/iac-diagram", { repo: wt, ref: "feature/x" }));
  assert.equal(iac.status, 200);
  assert.ok(
    JSON.stringify(iac.json).includes("aws_s3_bucket.smoke"),
    "S3 のリソースが、構成図にあること",
  );
  assert.equal(iac.json.summary.permissionWidened, 1);
  // CloudFormation(YAML の読み手が、束の中から動くこと)
  const cfn = await signed(
    "GET",
    q("/api/iac-diagram", { repo: wt, ref: "feature/x", source: "cloudformation" }),
  );
  assert.equal(cfn.status, 200);
  assert.deepEqual(cfn.json.sources, ["terraform", "cloudformation"]);
  assert.ok(
    JSON.stringify(cfn.json).includes("stack.yaml:Smoke"),
    "テンプレートが、構成図にあること",
  );
  assert.equal(cfn.json.summary.permissionWidened, 1);
  const outside = await signed("GET", q("/api/resolve", { repo: tmpdir() }));
  assert.equal(outside.json.error, "not-allowed");
  assert.equal(stderr, "", `標準エラーに出力がある: ${stderr}`);
  console.log(`app smoke ok: node ${process.version}`);
} finally {
  child?.kill("SIGTERM");
  rmSync(dir, { recursive: true, force: true });
}
