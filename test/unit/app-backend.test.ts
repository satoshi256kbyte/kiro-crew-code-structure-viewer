/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-explicit-any -- テストで、JSON の応答を、ゆるく読むため */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHandler } from "../../src/app/handler";
import { startAppBackend } from "../../src/app/main";
import { signedFetch, TEST_SECRET } from "../fixtures/app-client";
import { buildWorktreeFixture, hideMainRepo, type WorktreeFixture } from "../fixtures/worktrees";

let dir: string;
let home: string;
let fx: WorktreeFixture;
let server: Server;
let origin: string;

const writeSettings = (roots: string[]): void => {
  const data = join(home, "apps", "sabun-miru", "data");
  mkdirSync(data, { recursive: true });
  writeFileSync(join(data, "settings.json"), JSON.stringify({ allowedRoots: roots }));
};

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "rsv-app-"));
  home = join(dir, "kc-home");
  fx = buildWorktreeFixture(join(dir, "w"));
  writeSettings([fx.root]);
  server = startAppBackend({
    env: {
      PORT: "0",
      KIROCREW_PROXY_SECRET: TEST_SECRET,
      KIROCREW_HOME: home,
      KIROCREW_APP_NAME: "sabun-miru",
      HOME: "/nonexistent-home",
    },
  });
  await new Promise((resolve) => server.once("listening", resolve));
  origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  rmSync(dir, { recursive: true, force: true });
});

const q = (path: string, params: Record<string, string>): string =>
  `${path}?${new URLSearchParams(params).toString()}`;

describe("App のバックエンド", () => {
  it("127.0.0.1 だけで待ち受ける", () => {
    expect((server.address() as AddressInfo).address).toBe("127.0.0.1");
  });

  it("/health は署名なしで答える。ほかは、署名がなければ 401", async () => {
    const health = await fetch(`${origin}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok" });
    const unsigned = await fetch(`${origin}${q("/api/resolve", { repo: fx.main })}`);
    expect(unsigned.status).toBe(401);
    expect(unsigned.headers.get("cache-control")).toBe("no-store");
    const wrong = await signedFetch(
      origin,
      "GET",
      q("/api/resolve", { repo: fx.main }),
      undefined,
      "x",
    );
    expect(wrong.status).toBe(401);
  });

  it("resolve: 作業ツリーのブランチと、基準ブランチ", async () => {
    const r = await signedFetch(origin, "GET", q("/api/resolve", { repo: fx.docs }));
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({
      name: "main",
      folder: "wt-docs",
      kind: "linked",
      ref: "feature/docs",
      detached: null,
      base: "main",
    });
  });

  it("resolve: 切り離しは、短いコミットの名前。元のフォルダーは、その HEAD のブランチ", async () => {
    const d = await signedFetch(origin, "GET", q("/api/resolve", { repo: fx.detached }));
    expect(d.json).toMatchObject({ kind: "linked", ref: null, detached: fx.detachedSha });
    const m = await signedFetch(origin, "GET", q("/api/resolve", { repo: fx.main }));
    expect(m.json).toMatchObject({ kind: "plain", ref: "feature/tree", base: "main" });
  });

  it("resolve: 範囲の外は、理由と文", async () => {
    const r = await signedFetch(origin, "GET", q("/api/resolve", { repo: tmpdir() }));
    expect(r.status).toBe(200);
    expect(r.json).toEqual({
      error: "not-allowed",
      message: expect.stringContaining("範囲の外") as string,
    });
  });

  it("データの API は、開いたフォルダーで答える。作業ツリーの HEAD が、編集中のブランチ", async () => {
    const r = await signedFetch(origin, "GET", q("/api/change-tree", { repo: fx.docs }));
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ repo: "wt-docs", branch: "feature/docs", base: "main" });
    const other = await signedFetch(
      origin,
      "GET",
      q("/api/change-tree", { repo: fx.main, ref: "feature/docs" }),
    );
    expect(other.json.branch).toBe("feature/docs");
  });

  it("クラス図(解析の wasm)と、POST の注意キーワード", async () => {
    const diagram = await signedFetch(
      origin,
      "GET",
      q("/api/class-diagram", { repo: fx.main, ref: "feature/classes" }),
    );
    expect(diagram.status).toBe(200);
    expect(diagram.json.branch).toBe("feature/classes");
    const keywords = await signedFetch(
      origin,
      "POST",
      q("/api/keywords", { repo: fx.main, ref: "feature/keywords" }),
      { disabled: [], custom: [] },
    );
    expect(keywords.status).toBe(200);
    expect(keywords.json.branch).toBe("feature/keywords");
  });

  it("指標: 選んだブランチが別の作業ツリーで開かれていれば、そこの作業中のレポート", async () => {
    const r = await signedFetch(
      origin,
      "GET",
      q("/api/metrics", { repo: fx.main, ref: "feature/metrics" }),
    );
    const file = r.json.files.find((f: any) => f.path === "lib/calc.py");
    expect(file.metrics.coverage.head).toBe(95);
  });

  it("repos: 範囲の中のリポジトリを、元のリポジトリごとに", async () => {
    const r = await signedFetch(origin, "GET", "/api/repos");
    expect(r.status).toBe(200);
    expect(r.json.repos.map((g: any) => g.name)).toEqual(["main"]);
    expect(r.json.repos[0].worktrees.map((w: any) => w.name)).toEqual([
      "main",
      "wt-detached",
      "wt-docs",
      "wt-metrics",
    ]);
  });

  it("repo がない、知らない道、範囲の外、許さない方法は、断る", async () => {
    expect((await signedFetch(origin, "GET", "/api/change-tree")).status).toBe(400);
    expect((await signedFetch(origin, "GET", q("/api/etc", { repo: fx.main }))).status).toBe(404);
    expect(
      (await signedFetch(origin, "GET", q("/api/change-tree", { repo: tmpdir() }))).json,
    ).toEqual({ error: "not-allowed" });
    const bad = await signedFetch(origin, "POST", q("/api/keywords", { repo: fx.main }), undefined);
    expect(bad.status).toBe(400);
  });

  it("設定を書き換えると、再起動なしで、範囲が変わる", async () => {
    writeSettings([fx.docs]);
    try {
      const r = await signedFetch(origin, "GET", q("/api/resolve", { repo: fx.metrics }));
      expect(r.json.error).toBe("not-allowed");
    } finally {
      writeSettings([fx.root]);
    }
  });

  it("元のリポジトリが見えない作業ツリーは、resolve で理由、API は 503", async () => {
    const own = buildWorktreeFixture(join(fx.root, "hide"));
    hideMainRepo(own);
    const r = await signedFetch(origin, "GET", q("/api/resolve", { repo: own.docs }));
    expect(r.json.error).toBe("pointer-not-visible");
    const t = await signedFetch(origin, "GET", q("/api/change-tree", { repo: own.docs }));
    expect(t).toEqual({ status: 503, json: { error: "pointer-not-visible" } });
  });
});

describe("App のバックエンドの、失敗の扱い", () => {
  it("大きすぎる本文は、読み切らずに断る(署名が合わない)", async () => {
    const r = await signedFetch(origin, "POST", q("/api/keywords", { repo: fx.main }), {
      x: "a".repeat(130 * 1024),
    });
    expect(r.status).toBe(401);
  });
  it("git が読めない .git(形だけのもの)は、基準なし", async () => {
    const fake = join(fx.root, "fake");
    mkdirSync(join(fake, ".git"), { recursive: true });
    writeFileSync(join(fake, ".git", "HEAD"), "ref: refs/heads/main\n");
    const r = await signedFetch(origin, "GET", q("/api/resolve", { repo: fake }));
    expect(r.json).toMatchObject({ kind: "plain", ref: "main", base: null });
  });
  it("PORT が数でないときは、空いている番号で、127.0.0.1 に待ち受ける", async () => {
    const broken = startAppBackend({ env: { PORT: "x", KIROCREW_PROXY_SECRET: TEST_SECRET } });
    await new Promise((resolve) => broken.once("listening", resolve));
    const o = `http://127.0.0.1:${String((broken.address() as AddressInfo).port)}`;
    try {
      expect((broken.address() as AddressInfo).address).toBe("127.0.0.1");
      const r = await signedFetch(o, "POST", q("/api/keywords", { repo: "/" }), undefined);
      expect([400, 503]).toContain(r.status);
    } finally {
      await new Promise((resolve) => broken.close(resolve));
    }
  });
});

describe("createHandler の境目", () => {
  const ok = createHandler({
    verify: () => true,
    workspace: () => Promise.reject(new Error("unused")),
    baseOf: () => Promise.resolve(null),
  });
  it("GET と POST のほかは 405。大きすぎる本文は 413", async () => {
    expect(
      await ok({ method: "PUT", target: "/api/x", body: Buffer.alloc(0), headers: {} }),
    ).toMatchObject({ status: 405 });
    expect(
      await ok({
        method: "POST",
        target: "/api/x",
        body: Buffer.alloc(64 * 1024 + 1),
        headers: {},
      }),
    ).toMatchObject({ status: 413 });
  });
  it("/health は GET だけ。POST は署名を求める", async () => {
    const deny = createHandler({
      verify: () => false,
      workspace: () => Promise.reject(new Error("unused")),
      baseOf: () => Promise.resolve(null),
    });
    expect(
      await deny({ method: "POST", target: "/health", body: Buffer.alloc(0), headers: {} }),
    ).toMatchObject({ status: 401 });
  });
});

describe("クエリの名前", () => {
  it("__proto__ という名前のクエリは、捨てる(property を書かない)", async () => {
    const r = await signedFetch(
      origin,
      "GET",
      `/api/change-tree?repo=${encodeURIComponent(fx.main)}&__proto__=x&ref=feature/docs`,
    );
    expect(r.status).toBe(200);
    expect(r.json.branch).toBe("feature/docs");
  });
});
