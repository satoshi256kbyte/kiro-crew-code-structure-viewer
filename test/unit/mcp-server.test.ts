/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return -- テストで、JSON の応答を、ゆるく読むため */
import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAX_LINE } from "../../src/mcp/rpc";
import { API_PATHS } from "../../src/mcp/tools";
import {
  buildWorktreeFixture,
  hideMainRepo,
  pointElsewhere,
  type WorktreeFixture,
} from "../fixtures/worktrees";
import { mcpClient, structured } from "../fixtures/mcp-client";

let dir: string;
let fx: WorktreeFixture;
/** 起動したフォルダー(信頼される)。対象とは、別の場所。 */
let elsewhere: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "rsv-mcp-"));
  elsewhere = mkdtempSync(join(tmpdir(), "rsv-mcp-cwd-"));
  fx = buildWorktreeFixture(join(dir, "w"));
});
afterAll(() => {
  rmSync(elsewhere, { recursive: true, force: true });
  rmSync(dir, { recursive: true, force: true });
});

type Options = { env: Record<string, string>; cwd: string };
const allowAll = (): Options => ({ env: { SABUN_MIRU_ALLOWED_ROOTS: fx.root }, cwd: elsewhere });
const open = async (args: unknown, options: Options = allowAll()) =>
  mcpClient(options).request("tools/call", { name: "open_sabun_miru", arguments: args });

describe("プロトコル", () => {
  it("initialize: 知っている版はそのまま、知らない版は 2025-06-18 を返す", async () => {
    const c = mcpClient(allowAll());
    for (const [asked, given] of [
      ["2024-11-05", "2024-11-05"],
      ["2025-11-25", "2025-11-25"],
      ["2030-01-01", "2025-06-18"],
    ] as const) {
      const r = await c.request("initialize", { protocolVersion: asked, capabilities: {} });
      expect(r.result).toMatchObject({
        protocolVersion: given,
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: "sabun-miru", version: "0.0.0-test" },
      });
    }
    expect((await c.request("initialize")).result.protocolVersion).toBe("2025-06-18");
    expect((await c.request("initialize", null)).result.protocolVersion).toBe("2025-06-18");
  });

  it("ping、通知、知らないメソッド", async () => {
    const c = mcpClient(allowAll());
    expect((await c.request("ping")).result).toEqual({});
    c.notify("notifications/initialized");
    expect((await c.request("nope")).error).toMatchObject({ code: -32601 });
  });

  it("tools/list: MCP Apps の形(resourceUri、visibility)。画面専用のツールは app だけ", async () => {
    const tools = (await mcpClient(allowAll()).request("tools/list")).result.tools as any[];
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    expect(Object.keys(byName as object).sort()).toEqual(["open_sabun_miru", "sabun_miru_api"]);
    expect(byName["open_sabun_miru"]._meta).toEqual({
      ui: { resourceUri: "ui://sabun-miru/app", visibility: ["model", "app"] },
    });
    expect(byName["sabun_miru_api"]._meta).toEqual({ ui: { visibility: ["app"] } });
    expect(byName["sabun_miru_api"].inputSchema.properties.path.enum).toEqual(API_PATHS);
    for (const t of tools) {
      expect(t.annotations.readOnlyHint).toBe(true);
      expect(t.inputSchema.type).toBe("object");
    }
  });

  it("resources: ui:// のリソースを、text/html;profile=mcp-app で返す。csp は空", async () => {
    const c = mcpClient(allowAll());
    const list = (await c.request("resources/list")).result.resources;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      uri: "ui://sabun-miru/app",
      mimeType: "text/html;profile=mcp-app",
    });
    const read = (await c.request("resources/read", { uri: "ui://sabun-miru/app" })).result;
    expect(read.contents).toEqual([
      {
        uri: "ui://sabun-miru/app",
        mimeType: "text/html;profile=mcp-app",
        text: "<html>test</html>",
        _meta: {
          ui: {
            csp: { connectDomains: [], resourceDomains: [], frameDomains: [], baseUriDomains: [] },
            prefersBorder: true,
          },
        },
      },
    ]);
    expect((await c.request("resources/read", { uri: "ui://other" })).error.code).toBe(-32002);
    expect((await c.request("resources/read", {})).error.code).toBe(-32602);
    expect((await c.request("resources/read", null)).error.code).toBe(-32602);
  });

  it("長すぎる行には、エラーを 1 つ返して、改行まで捨てる。そのあとの要求は、動く", async () => {
    const c = mcpClient(allowAll());
    c.raw("x".repeat(MAX_LINE + 1));
    c.raw("y".repeat(10));
    c.raw('\n{"jsonrpc":"2.0","id":1,"method":"ping"}\n');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(c.out).toHaveLength(2);
    expect(c.out[0]).toMatchObject({ id: null, error: { code: -32600 } });
    expect(c.out[1]).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
  });
});

describe("open_sabun_miru", () => {
  it("フォルダーを渡すと、画面の対象を返す(ふつうのリポジトリ)", async () => {
    const r = await open({ repoPath: fx.main });
    expect(r.result.isError).toBeUndefined();
    expect(r.result._meta).toEqual({ ui: { resourceUri: "ui://sabun-miru/app" } });
    expect(structured(r)).toMatchObject({
      name: "main",
      kind: "plain",
      ref: "feature/tree",
      detached: null,
    });
    expect(r.result.content[0].text).toContain("ブランチ feature/tree");
  });

  it("作業ツリーのフォルダーを渡すと、その作業ツリーのブランチ", async () => {
    const r = await open({ repoPath: fx.docs });
    expect(structured(r)).toMatchObject({ kind: "linked", ref: "feature/docs", name: "main" });
    expect(r.result.content[0].text).toContain("作業ツリー wt-docs");
  });

  it("切り離した作業ツリーは、短いコミットの名前と断りを返す", async () => {
    const r = await open({ repoPath: fx.detached });
    expect(structured(r)).toMatchObject({ kind: "linked", ref: null, detached: fx.detachedSha });
    expect(r.result.content[0].text).toContain(`コミット ${fx.detachedSha} を見ています`);
  });

  it("ブランチを渡すと、それを最初に見るブランチにする", async () => {
    const r = await open({ repoPath: fx.docs, ref: "feature/diff" });
    expect(structured(r).ref).toBe("feature/diff");
    expect(r.result.content[0].text).toContain("ブランチ feature/diff");
  });

  it("フォルダーを渡さないと、クライアントの作業フォルダー、環境変数、起動したフォルダーの順", async () => {
    const roots = { roots: [{ uri: pathToFileURL(fx.metrics).href }, { uri: "https://x" }] };
    const withRoots = mcpClient({ env: {}, cwd: fx.main }, (m) =>
      m === "roots/list" ? roots : null,
    );
    await withRoots.request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: { roots: {} },
    });
    const a = await withRoots.request("tools/call", { name: "open_sabun_miru", arguments: {} });
    expect(structured(a)).toMatchObject({ ref: "feature/metrics" });

    const env = await open({}, { env: { SABUN_MIRU_DEFAULT_REPO: fx.docs }, cwd: fx.main });
    expect(structured(env).ref).toBe("feature/docs");

    const cwd = await open({}, { env: {}, cwd: join(fx.detached) });
    expect(structured(cwd).kind).toBe("linked");
    const sub = await open({}, { env: {}, cwd: join(fx.main, "src") });
    expect(structured(sub)).toMatchObject({ name: "main", ref: "feature/tree" });
  });

  it("クライアントが roots を持たない、答えない、形が違うときは、次の既定に進む", async () => {
    for (const reply of [
      null,
      { roots: "x" },
      { roots: [null, { uri: 1 }, { uri: "file://%" }] },
    ]) {
      const c = mcpClient({ env: {}, cwd: fx.docs, rootsTimeoutMs: 20 }, () => reply);
      await c.request("initialize", { capabilities: { roots: {} } });
      const r = await c.request("tools/call", { name: "open_sabun_miru", arguments: {} });
      expect(structured(r).ref).toBe("feature/docs");
    }
    const without = mcpClient({ env: {}, cwd: fx.docs });
    await without.request("initialize", { capabilities: {} });
    expect(structured(await without.request("tools/call", { name: "open_sabun_miru" })).ref).toBe(
      "feature/docs",
    );
  });

  it("範囲の外、リポジトリでない、ない、元が見えない、指し返さない: 理由つきで、isError", async () => {
    const cases: [string, string, () => string][] = [
      ["not-allowed", "範囲の外", () => tmpdir()],
      ["not-found", "ない", () => join(fx.root, "nothing")],
      ["not-a-repo", "リポジトリでない", () => fx.root],
      [
        "pointer-invalid",
        "指し返さない",
        () => pointElsewhere(buildWorktreeFixture(join(fx.root, "forge")), fx.main),
      ],
    ];
    for (const [code, , path] of cases) {
      const r = await open({ repoPath: path() });
      expect(r.result.isError).toBe(true);
      expect(structured(r)).toEqual({ error: code });
      expect(r.result._meta.ui.resourceUri).toBe("ui://sabun-miru/app");
      // 文には、パスを含めない
      expect(r.result.content[0].text).not.toContain(dir);
    }
  });

  it("元のリポジトリが見えない作業ツリーは、pointer-not-visible(最後に行う: 元を動かす)", async () => {
    const local = buildWorktreeFixture(join(dir, "hide"));
    hideMainRepo(local);
    const r = await open(
      { repoPath: local.docs },
      { env: { SABUN_MIRU_ALLOWED_ROOTS: local.root }, cwd: elsewhere },
    );
    expect(structured(r)).toEqual({ error: "pointer-not-visible" });
    expect(r.result.content[0].text).toContain("元のリポジトリが、見えません");
  });

  it("入力が正しくないときは、内容を書かずに、-32602", async () => {
    const bad: unknown[] = [
      { repoPath: 1 },
      { repoPath: "x".repeat(5000) },
      { repoPath: "/a\nb" },
      { ref: "" },
      { ref: "x".repeat(201) },
      { ref: 1 },
      [],
      "x",
    ];
    for (const args of bad) {
      const r = await open(args);
      expect(r.error).toEqual({ code: -32602, message: expect.stringMatching(/^invalid/) });
    }
    const c = mcpClient(allowAll());
    expect((await c.request("tools/call", { name: "unknown" })).error.code).toBe(-32602);
    expect((await c.request("tools/call", {})).error.code).toBe(-32602);
    expect((await c.request("tools/call", null)).error.code).toBe(-32602);
  });
});

describe("sabun_miru_api", () => {
  const api = async (args: unknown, options: Options = allowAll()) => {
    const r = await mcpClient(options).request("tools/call", {
      name: "sabun_miru_api",
      arguments: args,
    });
    return r.result === undefined
      ? r
      : { status: structured(r).status as number, body: JSON.parse(structured(r).body as string) };
  };

  it("変更ツリー: 作業ツリーの HEAD のブランチが、既定", async () => {
    const r = (await api({ repo: fx.docs, method: "GET", path: "/api/change-tree" })) as any;
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ repo: "wt-docs", branch: "feature/docs", base: "main" });
    expect(r.body.changes.totals.files).toBe(1);
  });

  it("切り離した作業ツリーでは、基準ブランチが既定", async () => {
    const r = (await api({ repo: fx.detached, method: "GET", path: "/api/change-tree" })) as any;
    expect(r.body).toMatchObject({ branch: "main" });
  });

  it("クエリと、POST の本文を渡せる", async () => {
    const tree = (await api({
      repo: fx.main,
      method: "GET",
      path: "/api/change-tree",
      query: { ref: "feature/docs" },
    })) as any;
    expect(tree.body.branch).toBe("feature/docs");
    const post = (await api({
      repo: fx.main,
      method: "POST",
      path: "/api/keywords",
      query: { ref: "feature/keywords" },
      body: { disabled: [], custom: [] },
    })) as any;
    expect(post.status).toBe(200);
    expect(post.body.branch).toBe("feature/keywords");
    const bad = (await api({
      repo: fx.main,
      method: "POST",
      path: "/api/keywords",
      body: { x: 1 },
    })) as any;
    expect(bad).toMatchObject({ status: 400, body: { error: "invalid-settings" } });
    const unknown = (await api({
      repo: fx.main,
      method: "GET",
      path: "/api/change-tree",
      query: { ref: "nope" },
    })) as any;
    expect(unknown).toMatchObject({ status: 400, body: { error: "unknown-branch" } });
  });

  it("指標: 選んだブランチが別の作業ツリーで開かれているなら、その作業中のレポートを読む", async () => {
    const coverage = async (options: Options = allowAll()) => {
      const r = (await api(
        { repo: fx.main, method: "GET", path: "/api/metrics", query: { ref: "feature/metrics" } },
        options,
      )) as any;
      return r.body.files.find((f: any) => f.path === "lib/calc.py").metrics.coverage.head;
    };
    // wt-metrics の作業中の coverage.xml は 95%。コミットされたものは 85%
    expect(await coverage()).toBe(95);
    // その作業ツリーが範囲の外なら、コミットのレポートだけ
    expect(await coverage({ env: { SABUN_MIRU_ALLOWED_ROOTS: fx.main }, cwd: elsewhere })).toBe(85);
    // 開いたフォルダーそのものが、そのブランチなら、そのフォルダー
    const own = (await api({
      repo: fx.metrics,
      method: "GET",
      path: "/api/metrics",
      query: { ref: "feature/metrics" },
    })) as any;
    expect(own.body.files.find((f: any) => f.path === "lib/calc.py").metrics.coverage.head).toBe(
      95,
    );
    // どこにも開かれていないブランチは、コミットのレポート
    const none = (await api({
      repo: fx.docs,
      method: "GET",
      path: "/api/metrics",
      query: { ref: "feature/same" },
    })) as any;
    expect(none.status).toBe(200);
  });

  it("/api/worktrees: 一覧を返す", async () => {
    const r = (await api({ repo: fx.docs, method: "GET", path: "/api/worktrees" })) as any;
    expect(r.status).toBe(200);
    expect(r.body.current).toMatchObject({ name: "wt-docs", kind: "linked", ref: "feature/docs" });
    expect(r.body.repos[0].worktrees.map((w: any) => w.name)).toEqual([
      "main",
      "wt-detached",
      "wt-docs",
      "wt-metrics",
    ]);
  });

  it("許す道の外は 404。範囲の外のフォルダーは 503 と理由", async () => {
    expect(await api({ repo: fx.main, method: "GET", path: "/etc/passwd" })).toMatchObject({
      status: 404,
      body: { error: "not-found" },
    });
    expect(await api({ repo: fx.main, method: "GET", path: "/healthz" })).toMatchObject({
      status: 404,
    });
    expect(await api({ repo: tmpdir(), method: "GET", path: "/api/change-tree" })).toMatchObject({
      status: 503,
      body: { error: "not-allowed" },
    });
    expect(await api({ repo: "relative", method: "GET", path: "/api/change-tree" })).toMatchObject({
      status: 503,
      body: { error: "not-found" },
    });
  });

  it("__proto__ という名前のクエリは、捨てる", async () => {
    const r = (await api({
      repo: fx.main,
      method: "GET",
      path: "/api/change-tree",
      query: JSON.parse('{"__proto__":"x","ref":"feature/docs"}') as Record<string, string>,
    })) as any;
    expect(r.status).toBe(200);
    expect(r.body.branch).toBe("feature/docs");
  });

  it("入力が正しくないときは、-32602", async () => {
    const bad: unknown[] = [
      {},
      { repo: fx.main, method: "PUT", path: "/api/change-tree" },
      { repo: fx.main, method: "GET" },
      { repo: fx.main, method: "GET", path: 1 },
      { repo: fx.main, method: "GET", path: "/api/metrics", query: "x" },
      { repo: fx.main, method: "GET", path: "/api/metrics", query: { a: 1 } },
      { repo: fx.main, method: "GET", path: "/api/metrics", query: { "a\n": "1" } },
      { repo: fx.main, method: "GET", path: "/api/metrics", query: { a: "x".repeat(5000) } },
      {
        repo: fx.main,
        method: "GET",
        path: "/api/metrics",
        query: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`k${String(i)}`, "v"])),
      },
      { repo: fx.main, method: "POST", path: "/api/keywords", body: "x".repeat(70_000) },
    ];
    for (const args of bad) {
      const r = (await api(args)) as any;
      expect(r.error).toMatchObject({ code: -32602 });
    }
  });

  it("元のリポジトリが見えない作業ツリーは 503 pointer-not-visible。500 にしない", async () => {
    const local = buildWorktreeFixture(join(dir, "hide2"));
    hideMainRepo(local);
    const r = await api(
      { repo: local.docs, method: "GET", path: "/api/change-tree" },
      { env: { SABUN_MIRU_ALLOWED_ROOTS: local.root }, cwd: elsewhere },
    );
    expect(r).toMatchObject({ status: 503, body: { error: "pointer-not-visible" } });
  });
});

describe("読み取り専用", () => {
  /** フォルダーの中の、すべてのファイルの、名前、大きさ、更新の時刻。 */
  const snapshot = (root: string): string[] =>
    readdirSync(root, { recursive: true, encoding: "utf8" }).map((name) => {
      const info = statSync(join(root, name));
      return `${name}:${String(info.size)}:${String(info.mtimeMs)}`;
    });

  it("開いて、すべての API を呼んでも、対象のリポジトリは何も変わらない", async () => {
    const local = buildWorktreeFixture(join(dir, "ro"));
    const before = snapshot(local.root);
    const c = mcpClient({ env: { SABUN_MIRU_ALLOWED_ROOTS: local.root }, cwd: elsewhere });
    await c.request("tools/call", {
      name: "open_sabun_miru",
      arguments: { repoPath: local.metrics },
    });
    for (const path of API_PATHS) {
      for (const repo of [local.main, local.metrics, local.detached]) {
        await c.request("tools/call", {
          name: "sabun_miru_api",
          arguments: { repo, method: "GET", path, query: { ref: "feature/metrics" } },
        });
      }
    }
    expect(snapshot(local.root)).toEqual(before);
  });
});
