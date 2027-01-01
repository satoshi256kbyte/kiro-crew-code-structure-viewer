import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app";
import type { GitPort } from "../../src/core/ports";

let webRoot: string;
beforeAll(() => {
  webRoot = mkdtempSync(join(tmpdir(), "rsv-web-"));
  mkdirSync(join(webRoot, "assets"));
  writeFileSync(
    join(webRoot, "index.html"),
    "<!doctype html><title>Kiro Crew Code Structure Viewer</title>",
  );
  writeFileSync(join(webRoot, "assets", "app.js"), "console.log(1)");
});
afterAll(() => {
  rmSync(webRoot, { recursive: true, force: true });
});

const git: GitPort = {
  listBranches: () => Promise.resolve(["feature/x", "main"]),
  currentBranch: () => Promise.resolve("feature/x"),
  originHead: () => Promise.resolve(null),
  diff: () => Promise.resolve({ nameStatus: "A\0a.txt\0", numstat: "1\t0\ta.txt\0" }),
};

describe("createApp", () => {
  const app = createApp();
  it("/healthz は ok を返す", async () => {
    const res = await app.request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });
  it("/ は画面のファイルを返す", async () => {
    const res = await createApp({ webRoot }).request("/");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(await res.text()).toContain("Kiro Crew Code Structure Viewer");
  });
  it("/assets/ 以下の画面のファイルを返す", async () => {
    const res = await createApp({ webRoot }).request("/assets/app.js");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("console.log(1)");
  });
  it("画面のフォルダーの外は読ませない", async () => {
    const a = createApp({ webRoot });
    expect((await a.request("/assets/../../package.json")).status).toBe(404);
    expect((await a.request("/assets/%2e%2e/index.html")).status).toBe(404);
  });
  it("安全のためのヘッダーを付ける", async () => {
    const res = await app.request("/healthz");
    expect(res.headers.get("content-security-policy")).toBe("default-src 'self'");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });
  it("ないパスは 404", async () => {
    expect((await app.request("/nothing")).status).toBe(404);
  });
});

describe("GET /api/change-tree", () => {
  const app = createApp({ git, repoName: "sample" });
  it("既定では、編集中のブランチの差を返す", async () => {
    const res = await app.request("/api/change-tree");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      repo: "sample",
      branch: "feature/x",
      base: "main",
      changes: { totals: { files: 1, additions: 1, deletions: 0 } },
    });
  });
  it("ref で、見るブランチを選ぶ", async () => {
    const res = await app.request("/api/change-tree?ref=main");
    expect(await res.json()).toMatchObject({ branch: "main" });
  });
  it("一覧にないブランチは 400", async () => {
    const res = await app.request("/api/change-tree?ref=nope");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "unknown-branch" });
  });
  it("対象がなければ 503", async () => {
    const res = await createApp().request("/api/change-tree");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "no-target" });
  });
  it("git が失敗したら、中身を含めず 500", async () => {
    const failing = createApp({
      git: { ...git, listBranches: () => Promise.reject(new Error("SECRET source")) },
      repoName: "s",
    });
    const res = await failing.request("/api/change-tree");
    expect(res.status).toBe(500);
    expect(await res.text()).toBe('{"error":"git-failed"}');
  });
  it("キャッシュさせない", async () => {
    const res = await app.request("/api/change-tree");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
