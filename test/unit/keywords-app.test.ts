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
