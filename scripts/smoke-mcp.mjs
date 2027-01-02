// 配布物の煙の確かめ: 実際の stdio の握手と、ツールの呼び出しを行う。依存なし(素の Node だけ)。
// 使い方: node scripts/smoke-mcp.mjs <sabun-miru-mcp.mjs のパス>
// 空のフォルダーから起動して、束が単体で動くこと(node_modules なし、ネットワークなし)を確かめる。失敗は、終了コード 1。
import { spawn, execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

/** Linux で、プロセスが開いているネットワークのソケット(待ち受けも、接続も)の数。Linux 以外は null。 */
function networkSockets(pid) {
  try {
    const inodes = new Set();
    for (const fd of readdirSync(`/proc/${pid}/fd`)) {
      try {
        const inode = /^socket:\[(\d+)\]$/.exec(readlinkSync(`/proc/${pid}/fd/${fd}`))?.[1];
        if (inode !== undefined) inodes.add(inode);
      } catch {
        // 調べている間に閉じた fd は、飛ばす
      }
    }
    let count = 0;
    for (const table of ["tcp", "tcp6", "udp", "udp6"]) {
      for (const row of readFileSync(`/proc/net/${table}`, "utf8").split("\n").slice(1)) {
        const columns = row.trim().split(/\s+/);
        if (inodes.has(columns[9])) count += 1;
      }
    }
    return count;
  } catch {
    return null;
  }
}

const bundle = resolve(process.argv[2] ?? "dist/sabun-miru-mcp.mjs");
const dir = realpathSync(mkdtempSync(join(tmpdir(), "sabun-miru-smoke-")));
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

try {
  // 対象: main と feature/x(Python のクラスを足す)。作業ツリー wt が feature/x を開いている
  const repo = join(dir, "repo");
  mkdirSync(repo);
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
  const wt = join(dir, "wt");
  git(repo, "worktree", "add", "-q", wt, "feature/x");
  const empty = join(dir, "empty");
  mkdirSync(empty);

  const child = spawn(process.execPath, [bundle], {
    cwd: empty,
    env: {
      PATH: process.env.PATH ?? "",
      HOME: process.env.HOME ?? "",
      SABUN_MIRU_ALLOWED_ROOTS: dir,
    },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (c) => (stderr += c));
  const waiting = new Map();
  let buffer = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    for (let i = buffer.indexOf("\n"); i >= 0; i = buffer.indexOf("\n")) {
      const line = buffer.slice(0, i);
      buffer = buffer.slice(i + 1);
      // 標準出力は、プロトコルのメッセージだけ
      const message = JSON.parse(line);
      assert.equal(message.jsonrpc, "2.0");
      waiting.get(message.id)?.(message);
    }
  });
  let id = 0;
  const call = (method, params) =>
    new Promise((ok, ng) => {
      const mine = ++id;
      const timer = setTimeout(() => ng(new Error(`timeout: ${method}\n${stderr}`)), 30000);
      waiting.set(mine, (m) => {
        clearTimeout(timer);
        ok(m);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: mine, method, params })}\n`);
    });
  const tool = async (name, args) => (await call("tools/call", { name, arguments: args })).result;

  const init = await call("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "smoke", version: "0" },
  });
  assert.equal(init.result.protocolVersion, "2025-06-18");
  assert.equal(init.result.serverInfo.name, "sabun-miru");
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);

  const list = (await call("tools/list", {})).result.tools;
  const open = list.find((t) => t.name === "open_sabun_miru");
  assert.equal(open._meta.ui.resourceUri, "ui://sabun-miru/app");
  assert.deepEqual(list.find((t) => t.name === "sabun_miru_api")._meta.ui.visibility, ["app"]);

  const res = (await call("resources/read", { uri: "ui://sabun-miru/app" })).result.contents[0];
  assert.equal(res.mimeType, "text/html;profile=mcp-app");
  assert.ok(res.text.includes("__SABUN_MIRU_EMBED__") && res.text.length > 10000);
  assert.ok(
    !/<script[^>]+src=|<link[^>]+href=|<iframe/i.test(res.text),
    "外部の読み込みがないこと",
  );

  // 作業ツリーを開く(編集中のブランチは、作業ツリーの HEAD)
  const opened = await tool("open_sabun_miru", { repoPath: wt });
  assert.equal(opened.isError, undefined);
  assert.equal(opened.structuredContent.kind, "linked");
  assert.equal(opened.structuredContent.ref, "feature/x");
  // クラス図(tree-sitter の wasm が、束の中から読めること)
  const api = await tool("sabun_miru_api", {
    repo: wt,
    method: "GET",
    path: "/api/class-diagram",
    query: { ref: "feature/x" },
  });
  assert.equal(api.structuredContent.status, 200);
  const diagram = JSON.parse(api.structuredContent.body);
  assert.ok(JSON.stringify(diagram).includes('"B"'), "クラス B が、クラス図にあること");
  // IaC の構成図(HCL の文法の wasm が、束の中から読めること)
  const iacApi = await tool("sabun_miru_api", {
    repo: wt,
    method: "GET",
    path: "/api/iac-diagram",
    query: { ref: "feature/x" },
  });
  assert.equal(iacApi.structuredContent.status, 200);
  const iac = JSON.parse(iacApi.structuredContent.body);
  assert.ok(
    JSON.stringify(iac).includes("aws_s3_bucket.smoke"),
    "S3 のリソースが、構成図にあること",
  );
  assert.equal(iac.summary.permissionWidened, 1);
  // CloudFormation(YAML の読み手が、束の中から動くこと)
  const cfnApi = await tool("sabun_miru_api", {
    repo: wt,
    method: "GET",
    path: "/api/iac-diagram",
    query: { ref: "feature/x", source: "cloudformation" },
  });
  const cfn = JSON.parse(cfnApi.structuredContent.body);
  assert.ok(JSON.stringify(cfn).includes("stack.yaml:Smoke"), "テンプレートが、構成図にあること");
  assert.equal(cfn.summary.permissionWidened, 1);
  // 範囲の外は断る
  const outside = await tool("open_sabun_miru", { repoPath: tmpdir() });
  assert.equal(outside.isError, true);
  assert.equal(outside.structuredContent.error, "not-allowed");
  // 引数なしでも、起動したフォルダー(リポジトリではない)を、理由つきで断る
  const none = await tool("open_sabun_miru", {});
  assert.equal(none.isError, true);

  // 待ち受けも、外への通信もしない
  const sockets = networkSockets(child.pid);
  assert.ok(sockets === null || sockets === 0, `ネットワークのソケットがある: ${sockets}`);

  child.stdin.end();
  await new Promise((ok) => child.once("exit", ok));
  assert.equal(stderr, "", `標準エラーに出力がある: ${stderr}`);
  console.log(`smoke ok: node ${process.version}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
