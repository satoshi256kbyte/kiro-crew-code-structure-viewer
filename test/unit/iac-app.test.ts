import { describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app";
import type { GitPort, HclParserPort, TreeListPort } from "../../src/core/ports";

const git: GitPort & TreeListPort = {
  listBranches: () => Promise.resolve(["feature/x", "main"]),
  currentBranch: () => Promise.resolve("feature/x"),
  originHead: () => Promise.resolve(null),
  readBranchFile: () => Promise.resolve('resource "aws_vpc" "main" {}'),
  readBaseFile: () => Promise.resolve(null),
  findClassFiles: () => Promise.resolve([]),
  findBaseClassFiles: () => Promise.resolve([]),
  diff: () => Promise.resolve({ nameStatus: "A\0infra/a.tf\0", numstat: "1\t0\tinfra/a.tf\0" }),
  fileDiff: () => Promise.resolve(""),
  listBranchFiles: () => Promise.resolve(["infra/a.tf"]),
  listBaseFiles: () => Promise.resolve([]),
};
const parser: HclParserPort = {
  parse: () =>
    Promise.resolve({
      blocks: [{ type: "resource", labels: ["aws_vpc", "main"], body: { attrs: [], blocks: [] } }],
    }),
};

describe("GET /api/iac-diagram", () => {
  const app = createApp({ git, tree: git, hclParser: parser });

  it("リソースを返す。キャッシュしない", async () => {
    const res = await app.request("/api/iac-diagram");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({
      branch: "feature/x",
      base: "main",
      resources: [{ id: "infra/aws_vpc.main", status: "added", type: "aws_vpc" }],
      edges: [],
      summary: { permissionWidened: 0, networkWidened: 0 },
    });
  });

  it("ref を受ける。一覧にないときは 400", async () => {
    expect(await (await app.request("/api/iac-diagram?ref=main")).json()).toMatchObject({
      branch: "main",
    });
    const res = await app.request("/api/iac-diagram?ref=nope");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "unknown-branch" });
  });

  it("source を受ける。応答に、source と sources がある。知らない形式は 400", async () => {
    const body = (await (await app.request("/api/iac-diagram")).json()) as Record<string, unknown>;
    expect(body).toMatchObject({ source: "terraform", sources: ["terraform"] });
    const cdk = await app.request("/api/iac-diagram?source=cdk");
    expect(cdk.status).toBe(200);
    expect(await cdk.json()).toMatchObject({
      source: "cdk",
      sources: ["terraform"],
      resources: [],
    });
    const bad = await app.request("/api/iac-diagram?source=pulumi");
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: "unknown-source" });
  });

  it("対象か、読み手か、一覧の口がないときは 503", async () => {
    for (const a of [
      createApp(),
      createApp({ tree: git, hclParser: parser }),
      createApp({ git, hclParser: parser }),
      createApp({ git, tree: git }),
    ]) {
      const res = await a.request("/api/iac-diagram");
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "no-target" });
    }
  });

  it("git が失敗したときは 500。理由や中身は返さない", async () => {
    const failing = createApp({
      git: { ...git, diff: () => Promise.reject(new Error("SECRET=1 in /home/x")) },
      tree: git,
      hclParser: parser,
    });
    const res = await failing.request("/api/iac-diagram");
    expect(res.status).toBe(500);
    expect(await res.text()).toBe('{"error":"git-failed"}');
  });
});
