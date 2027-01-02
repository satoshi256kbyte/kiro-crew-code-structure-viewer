import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app";
import type { ClassParserPort, GitPort, WorkTreePort } from "../../src/core/ports";

let webRoot: string;
beforeAll(() => {
  webRoot = mkdtempSync(join(tmpdir(), "rsv-web-"));
  mkdirSync(join(webRoot, "assets"));
  writeFileSync(join(webRoot, "index.html"), "<!doctype html><title>Sabun-miru</title>");
  writeFileSync(join(webRoot, "assets", "app.js"), "console.log(1)");
});
afterAll(() => {
  rmSync(webRoot, { recursive: true, force: true });
});

const git: GitPort = {
  listBranches: () => Promise.resolve(["feature/x", "main"]),
  currentBranch: () => Promise.resolve("feature/x"),
  originHead: () => Promise.resolve(null),
  readBranchFile: () => Promise.resolve(null),
  readBaseFile: () => Promise.resolve(null),
  findClassFiles: () => Promise.resolve([]),
  findBaseClassFiles: () => Promise.resolve([]),
  diff: () => Promise.resolve({ nameStatus: "A\0a.txt\0", numstat: "1\t0\ta.txt\0" }),
  fileDiff: () => Promise.resolve("@@ -0,0 +1 @@\n+x\n"),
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
    expect(await res.text()).toContain("Sabun-miru");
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

describe("GET /api/file-diff", () => {
  const app = createApp({ git, repoName: "sample" });
  it("編集中のブランチの、ファイルの差分を返す", async () => {
    const res = await app.request("/api/file-diff?path=a.txt");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      path: "a.txt",
      status: "added",
      reason: null,
      view: "diff",
      hunks: [{ lines: [{ kind: "added", oldNo: null, newNo: 1, text: "x" }] }],
      truncated: false,
    });
  });
  it("ref と view を受ける", async () => {
    const res = await app.request("/api/file-diff?path=a.txt&ref=main&view=file");
    expect(await res.json()).toMatchObject({ view: "file" });
  });
  it("パスの形が正しくなければ 400(path がない、絶対パス、..)", async () => {
    for (const q of ["", "?path=", "?path=/etc/passwd", "?path=../a.txt", "?path=a/../a.txt"]) {
      const res = await app.request(`/api/file-diff${q}`);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid-path" });
    }
  });
  it("view が正しくなければ 400", async () => {
    const res = await app.request("/api/file-diff?path=a.txt&view=all");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid-view" });
  });
  it("一覧にないブランチは 400", async () => {
    const res = await app.request("/api/file-diff?path=a.txt&ref=nope");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "unknown-branch" });
  });
  it("変更ツリーにないパスは 404", async () => {
    const res = await app.request("/api/file-diff?path=b.txt");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not-changed" });
  });
  it("対象がなければ 503", async () => {
    const res = await createApp().request("/api/file-diff?path=a.txt");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "no-target" });
  });
  it("git が失敗したら、中身を含めず 500。キャッシュさせない", async () => {
    const failing = createApp({
      git: { ...git, fileDiff: () => Promise.reject(new Error("SECRET source")) },
      repoName: "s",
    });
    const res = await failing.request("/api/file-diff?path=a.txt");
    expect(res.status).toBe(500);
    expect(await res.text()).toBe('{"error":"git-failed"}');
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
  it("秘密のファイルの中身を、答えに含めない", async () => {
    const secret = createApp({
      git: {
        ...git,
        diff: () => Promise.resolve({ nameStatus: "A\0.env\0", numstat: "1\t0\t.env\0" }),
        fileDiff: () => Promise.resolve("@@ -0,0 +1 @@\n+SECRET=1\n"),
      },
      repoName: "s",
    });
    const res = await secret.request("/api/file-diff?path=.env&view=file");
    expect(await res.text()).not.toContain("SECRET");
  });
});

describe("GET /api/class-diagram", () => {
  const parser: ClassParserPort = {
    languageOf: (path) => (path.endsWith(".py") ? "python" : null),
    parse: () =>
      Promise.resolve([
        {
          name: "A",
          kind: "class",
          bases: [],
          uses: [],
          methods: [{ name: "m", digest: "d" }],
          digest: "d",
        },
      ]),
  };
  const pyGit: GitPort = {
    ...git,
    diff: () => Promise.resolve({ nameStatus: "A\0a.py\0", numstat: "1\t0\ta.py\0" }),
    readBranchFile: () => Promise.resolve("class A: pass"),
  };
  const app = createApp({ git: pyGit, classParser: parser, repoName: "sample" });
  it("編集中のブランチの、クラス図を返す。キャッシュさせない", async () => {
    const res = await app.request("/api/class-diagram");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      branch: "feature/x",
      base: "main",
      classes: [
        {
          id: "a.py#A",
          name: "A",
          kind: "class",
          path: "a.py",
          language: "python",
          status: "added",
          methods: [{ name: "m", status: "unchanged" }],
          moreMethods: 0,
          coupling: 0,
          baseCoupling: null,
        },
      ],
      relations: [],
      notes: { unsupportedFiles: 0, unreadableFiles: 0, truncated: false },
    });
  });
  it("ref を受ける。一覧にないブランチは 400", async () => {
    expect(await (await app.request("/api/class-diagram?ref=main")).json()).toMatchObject({
      branch: "main",
    });
    const res = await app.request("/api/class-diagram?ref=nope");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "unknown-branch" });
  });
  it("対象か、解析の道具がなければ 503", async () => {
    for (const a of [createApp({ classParser: parser }), createApp({ git: pyGit })]) {
      const res = await a.request("/api/class-diagram");
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "no-target" });
    }
  });
  it("git が失敗したら、中身を含めず 500", async () => {
    const failing = createApp({
      git: { ...pyGit, readBranchFile: () => Promise.reject(new Error("SECRET source")) },
      classParser: parser,
    });
    const res = await failing.request("/api/class-diagram");
    expect(res.status).toBe(500);
    expect(await res.text()).toBe('{"error":"git-failed"}');
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

describe("GET /api/metrics", () => {
  const work: WorkTreePort = {
    readWorkFile: (path) =>
      Promise.resolve(
        path === "coverage.xml"
          ? '<coverage><class filename="a.py" line-rate="0.75"/></coverage>'
          : null,
      ),
  };
  const pyGit: GitPort = {
    ...git,
    diff: () => Promise.resolve({ nameStatus: "M\0a.py\0", numstat: "1\t1\ta.py\0" }),
  };
  const app = createApp({ git: pyGit, workTree: work, repoName: "sample" });
  it("編集中のブランチの、指標を返す。キャッシュさせない", async () => {
    const res = await app.request("/api/metrics");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      branch: "feature/x",
      base: "main",
      files: [
        {
          path: "a.py",
          language: "python",
          status: "modified",
          metrics: {
            coverage: { head: 75, base: null },
            complexity: { head: null, base: null },
            duplication: { head: null, base: null },
            lint: { head: null, base: null },
            todo: { head: null, base: null },
          },
        },
      ],
      unavailable: [
        { language: "python", metric: "complexity" },
        { language: "python", metric: "duplication" },
        { language: "python", metric: "lint" },
      ],
      freshness: [],
      notes: { truncated: false },
    });
  });
  it("時刻の口がつながっていると、古いかもしれないレポートを、freshness で返す", async () => {
    const stamped = createApp({
      git: pyGit,
      workTree: work,
      fileTimes: {
        workFileTimes: () =>
          Promise.resolve(
            new Map([
              ["coverage.xml", Date.parse("2027-01-02T08:00:00Z")],
              ["a.py", Date.parse("2027-01-02T10:00:00Z")],
            ]),
          ),
      },
      repoName: "sample",
    });
    const body = (await (await stamped.request("/api/metrics")).json()) as {
      freshness: { state: string; report: string; behindSeconds: number }[];
    };
    expect(body.freshness).toEqual([
      expect.objectContaining({ state: "stale", report: "coverage.xml", behindSeconds: 7200 }),
    ]);
  });
  it("ref を受ける。一覧にないブランチは 400", async () => {
    expect(await (await app.request("/api/metrics?ref=main")).json()).toMatchObject({
      branch: "main",
    });
    const res = await app.request("/api/metrics?ref=nope");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "unknown-branch" });
  });
  it("対象か、作業中のフォルダーの口がなければ 503", async () => {
    for (const a of [createApp({ workTree: work }), createApp({ git: pyGit })]) {
      const res = await a.request("/api/metrics");
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "no-target" });
    }
  });
  it("git が失敗したら、中身を含めず 500", async () => {
    const failing = createApp({
      git: { ...pyGit, readBranchFile: () => Promise.reject(new Error("SECRET source")) },
      workTree: work,
    });
    const res = await failing.request("/api/metrics");
    expect(res.status).toBe(500);
    expect(await res.text()).toBe('{"error":"git-failed"}');
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

describe("作業ツリーの一覧と、開けない理由", () => {
  const listing = {
    current: null,
    repos: [{ name: "r", worktrees: [] }],
    problem: null,
  } as const;

  it("/api/worktrees は、一覧を返す", async () => {
    const res = await createApp({ worktrees: () => Promise.resolve(listing) }).request(
      "/api/worktrees",
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual(listing);
  });

  it("口がなければ 503 no-target", async () => {
    const res = await createApp().request("/api/worktrees");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "no-target" });
  });

  it("開けない理由があると、データの API は 503 で理由を返し、git を動かさない", async () => {
    let touched = false;
    const spy: GitPort = {
      ...git,
      listBranches: () => {
        touched = true;
        return Promise.resolve([]);
      },
    };
    const app = createApp({ git: spy, check: () => Promise.resolve("pointer-not-visible") });
    for (const path of [
      "/api/change-tree",
      "/api/file-diff?path=a",
      "/api/class-diagram",
      "/api/iac-diagram",
      "/api/metrics",
      "/api/keywords",
    ]) {
      const res = await app.request(path);
      expect(res.status).toBe(503);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual({ error: "pointer-not-visible" });
    }
    expect(touched).toBe(false);
  });

  it("開けない理由があるとき、/api/worktrees は 200 で、理由だけを返す", async () => {
    const app = createApp({
      check: () => Promise.resolve("pointer-invalid"),
      worktrees: () => Promise.resolve(listing),
    });
    const res = await app.request("/api/worktrees");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ current: null, repos: [], problem: "pointer-invalid" });
  });

  it("理由がないときは、これまでどおり", async () => {
    const app = createApp({ git, check: () => Promise.resolve(null) });
    expect((await app.request("/api/change-tree")).status).toBe(200);
  });
});
