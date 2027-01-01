import { describe, expect, it } from "vitest";
import type { GitPort } from "../../src/core/ports";
import { createApp } from "../../src/server/app";

const git: GitPort = {
  listBranches: () => Promise.resolve(["feature/x", "main"]),
  currentBranch: () => Promise.resolve("feature/x"),
  originHead: () => Promise.resolve(null),
  readBranchFile: () => Promise.resolve("import subprocess\neval(x)\n"),
  readBaseFile: () => Promise.resolve("import subprocess\n"),
  findClassFiles: () => Promise.resolve([]),
  findBaseClassFiles: () => Promise.resolve([]),
  diff: () => Promise.resolve({ nameStatus: "M\0a.py\0", numstat: "1\t1\ta.py\0" }),
  fileDiff: () => Promise.resolve(""),
};

describe("GET /api/keywords", () => {
  const app = createApp({ git, repoName: "sample" });
  const keywords = [
    { keyword: "eval", category: "dynamic-exec", head: 1, base: 0 },
    { keyword: "subprocess", category: "os-command", head: 1, base: 1 },
  ];
  it("編集中のブランチの、注意キーワードを返す。キャッシュさせない", async () => {
    const res = await app.request("/api/keywords");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      branch: "feature/x",
      base: "main",
      files: [{ path: "a.py", language: "python", keywords }],
      summary: keywords,
      notes: { truncated: false, unreadableFiles: 0 },
    });
  });
  it("ref を受ける。一覧にないブランチは 400", async () => {
    expect(await (await app.request("/api/keywords?ref=main")).json()).toMatchObject({
      branch: "main",
    });
    const res = await app.request("/api/keywords?ref=nope");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "unknown-branch" });
  });
  it("対象がなければ 503", async () => {
    const res = await createApp().request("/api/keywords");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "no-target" });
  });
  it("git が失敗したら、中身を含めず 500", async () => {
    const failing = createApp({
      git: { ...git, readBranchFile: () => Promise.reject(new Error("SECRET source")) },
    });
    const res = await failing.request("/api/keywords");
    expect(res.status).toBe(500);
    expect(await res.text()).toBe('{"error":"git-failed"}');
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

describe("POST /api/keywords", () => {
  const app = createApp({ git, repoName: "sample" });
  const post = (body: unknown, type: string | null = "application/json", query = "") =>
    app.request(`/api/keywords${query}`, {
      method: "POST",
      headers: type === null ? {} : { "content-type": type },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  it("編集なしは、GET と同じ応答", async () => {
    const res = await post({});
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual(await (await app.request("/api/keywords")).json());
  });
  it("外したものと、足したものを、基準にも選んだブランチにも使う", async () => {
    const res = await post({
      disabled: ["eval"],
      custom: [{ keyword: "imp", category: "x:自分", language: "python", text: "IMPORT SUB" }],
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      summary: [
        { keyword: "subprocess", category: "os-command", head: 1, base: 1 },
        { keyword: "imp", category: "x:自分", head: 1, base: 1 },
      ],
    });
  });
  it("ref を受ける。一覧にないブランチは 400", async () => {
    expect(await (await post({}, "application/json", "?ref=main")).json()).toMatchObject({
      branch: "main",
    });
    const res = await post({}, "application/json", "?ref=nope");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "unknown-branch" });
  });
  it("決まりに合わない本文は 400。入力の中身を、返さない", async () => {
    for (const body of [
      { disabled: ["nope"] },
      { custom: [{ keyword: "SECRET-NAME", category: "x:a", language: "all", text: "" }] },
      { unknown: 1 },
      "not json",
      "[]",
    ]) {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(await res.text()).toBe('{"error":"invalid-settings"}');
    }
  });
  it("64 KB を超える本文は 400(長さの申告がなくても)", async () => {
    const big = JSON.stringify({ disabled: [], pad: "a".repeat(70_000) });
    const res = await post(big);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid-settings" });
    const just = await post(`{"disabled":[]}${" ".repeat(60_000)}`);
    expect(just.status).toBe(200);
  });
  it("Content-Type が application/json でなければ 415", async () => {
    for (const type of ["text/plain", "application/x-www-form-urlencoded", null]) {
      const res = await post({}, type);
      expect(res.status).toBe(415);
      expect(await res.json()).toEqual({ error: "unsupported-media-type" });
    }
    expect((await post({}, "application/json; charset=utf-8")).status).toBe(200);
  });
  it("対象がなければ 503。git が失敗したら、中身を含めず 500", async () => {
    const none = await createApp().request("/api/keywords", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(none.status).toBe(503);
    const failing = createApp({
      git: { ...git, readBranchFile: () => Promise.reject(new Error("SECRET source")) },
    });
    const res = await failing.request("/api/keywords", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(res.status).toBe(500);
    expect(await res.text()).toBe('{"error":"git-failed"}');
  });
});
