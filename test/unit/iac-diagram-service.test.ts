import { describe, expect, it } from "vitest";
import { createHclParser } from "../../src/adapters/hcl-parser";
import { loadIacDiagram } from "../../src/core/iac-diagram-service";
import type { GitPort, HclParserPort, TreeListPort } from "../../src/core/ports";

const parser = createHclParser();

interface Repo {
  /** 基準から分かれたところのファイル。 */
  base: Record<string, string>;
  /** ブランチの先頭のファイル。 */
  head: Record<string, string>;
}

/** ファイルの違いから、`git diff` の出力を作る。 */
function fakeGit(repo: Repo, over: Partial<GitPort & TreeListPort> = {}) {
  const reads: string[] = [];
  const paths = [...new Set([...Object.keys(repo.base), ...Object.keys(repo.head)])].sort();
  const changed = paths.filter((p) => repo.base[p] !== repo.head[p]);
  const status = (p: string): string =>
    repo.base[p] === undefined ? "A" : repo.head[p] === undefined ? "D" : "M";
  const git: GitPort & TreeListPort = {
    listBranches: () => Promise.resolve(["feature/x", "main"]),
    currentBranch: () => Promise.resolve("feature/x"),
    originHead: () => Promise.resolve(null),
    diff: () =>
      Promise.resolve({
        nameStatus: changed.flatMap((p) => [status(p), p]).join("\0") + "\0",
        numstat: changed.map((p) => `1\t1\t${p}`).join("\0") + "\0",
      }),
    fileDiff: () => Promise.resolve(""),
    readBranchFile(_branch, path) {
      reads.push(`branch:${path}`);
      return Promise.resolve(repo.head[path] ?? null);
    },
    readBaseFile(_base, _branch, path) {
      reads.push(`base:${path}`);
      return Promise.resolve(repo.base[path] ?? null);
    },
    findClassFiles: () => Promise.resolve([]),
    findBaseClassFiles: () => Promise.resolve([]),
    listBranchFiles: () => Promise.resolve(Object.keys(repo.head)),
    listBaseFiles: () => Promise.resolve(Object.keys(repo.base)),
    ...over,
  };
  return { git, reads };
}

const load = async (repo: Repo, over: Partial<GitPort & TreeListPort> = {}, ref?: string) => {
  const { git, reads } = fakeGit(repo, over);
  const result = await loadIacDiagram(git, git, parser, ref);
  if (!result.ok) throw new Error(result.error);
  return { ...result.value, reads };
};

describe("構成図を読む", () => {
  it("変更したファイルのリソースを、状態と線つきで返す", async () => {
    const v = await load({
      base: {
        "infra/a.tf":
          'resource "aws_vpc" "main" {\n cidr_block = "10.0.0.0/16"\n}\nresource "aws_subnet" "s" {\n vpc_id = aws_vpc.main.id\n}',
        "README.md": "x",
      },
      head: {
        "infra/a.tf":
          'resource "aws_vpc" "main" {\n cidr_block = "10.0.0.0/8"\n}\nresource "aws_subnet" "s" {\n vpc_id = aws_vpc.main.id\n}\nresource "aws_instance" "i" {\n subnet_id = aws_subnet.s.id\n}',
        "README.md": "y",
      },
    });
    expect(v.branch).toBe("feature/x");
    expect(v.base).toBe("main");
    expect(v.resources.map((r) => [r.id, r.status])).toEqual([
      ["infra/aws_vpc.main", "modified"],
      ["infra/aws_instance.i", "added"],
      ["infra/aws_subnet.s", "unchanged"],
    ]);
    expect(v.edges).toEqual([
      { from: "infra/aws_instance.i", to: "infra/aws_subnet.s" },
      { from: "infra/aws_subnet.s", to: "infra/aws_vpc.main" },
    ]);
    expect(v.notes).toEqual({
      unreadableFiles: 0,
      secretFiles: 0,
      truncated: false,
      unresolvedResources: 0,
      dataSources: 0,
      baseMissing: false,
      cdkOutMissing: [],
      cdkOutStale: [],
    });
  });

  it("基準が読めないファイル(追加)は、前の側を読まない。削除は、後の側を読まない", async () => {
    const v = await load({
      base: { "a/old.tf": 'resource "r" "gone" {}' },
      head: { "b/new.tf": 'resource "r" "fresh" {}' },
    });
    expect(v.resources.map((r) => [r.id, r.status])).toEqual([
      ["b/r.fresh", "added"],
      ["a/r.gone", "deleted"],
    ]);
    expect(v.reads.sort()).toEqual(["base:a/old.tf", "branch:b/new.tf"]);
  });

  it("同じフォルダーの、変更のないファイルは、1 度だけ読み、変数を置き換える", async () => {
    const vars = 'variable "n" {\n default = "a"\n}';
    const v = await load({
      base: { "infra/vars.tf": vars, "infra/main.tf": 'resource "r" "x" {\n v = var.n\n}' },
      head: {
        "infra/vars.tf": vars,
        "infra/main.tf": 'resource "r" "x" {\n v = var.n\n w = 1\n}',
      },
    });
    expect(v.resources[0]?.changes).toEqual([
      { name: "w", before: null, after: "1", hidden: false },
    ]);
    expect(v.reads.filter((r) => r.endsWith("vars.tf"))).toEqual(["branch:infra/vars.tf"]);
  });

  it("別のフォルダーのファイルは、読まない。サブフォルダーも、読まない", async () => {
    const v = await load({
      base: {
        "infra/a.tf": 'resource "r" "a" {}',
        "other/b.tf": 'resource "r" "b" {}',
        "infra/sub/c.tf": 'resource "r" "c" {}',
      },
      head: {
        "infra/a.tf": 'resource "r" "a" {\n x = 1\n}',
        "other/b.tf": 'resource "r" "b" {}',
        "infra/sub/c.tf": 'resource "r" "c" {}',
      },
    });
    expect(v.resources.map((r) => r.id)).toEqual(["infra/r.a"]);
    expect(v.reads.some((r) => r.includes("other/") || r.includes("sub/"))).toBe(false);
  });

  it("秘密を含みうるファイルは、読まず、数える。鍵のファイルは、読まず、数えない", async () => {
    const v = await load({
      base: {
        "infra/a.tf": 'resource "r" "a" {}',
        "infra/x.tfvars": "p=1",
        "infra/y.auto.tfvars": "q=1",
      },
      head: {
        "infra/a.tf": 'resource "r" "a" {\n x = 1\n}',
        "infra/x.tfvars": "p=2",
        "infra/y.auto.tfvars": "q=2",
        "infra/terraform.tfstate": "{}",
        "infra/terraform.tfstate.backup": "{}",
        "infra/z.tfvars.json": "{}",
        "infra/id_rsa": "key",
        ".env": "A=1",
      },
    });
    expect(v.notes.secretFiles).toBe(5);
    expect(v.reads.every((r) => r.endsWith("a.tf"))).toBe(true);
  });

  it("Terraform の変更がないときは、空。秘密のファイルだけの変更も、数だけ返す", async () => {
    const none = await load({ base: { "a.md": "a" }, head: { "a.md": "b" } });
    expect(none).toMatchObject({
      resources: [],
      edges: [],
      summary: { permissionWidened: 0, networkWidened: 0 },
    });
    expect(none.reads).toEqual([]);
    const onlySecret = await load({ base: { "a.tfvars": "a" }, head: { "a.tfvars": "b" } });
    expect(onlySecret.resources).toEqual([]);
    expect(onlySecret.notes.secretFiles).toBe(1);
  });

  it("基準かブランチがないときは、空で返す", async () => {
    const repo = { base: {}, head: {} };
    const noBase = await load(repo, { listBranches: () => Promise.resolve(["feature/x"]) });
    expect(noBase).toMatchObject({ base: null, resources: [] });
    const noBranch = await load(repo, {
      listBranches: () => Promise.resolve([]),
      currentBranch: () => Promise.resolve(null),
    });
    expect(noBranch).toMatchObject({ branch: null, base: null, resources: [] });
  });

  it("ブランチの名前が一覧にないときは、unknown-branch", async () => {
    const { git } = fakeGit({ base: {}, head: {} });
    expect(await loadIacDiagram(git, git, parser, "nope")).toEqual({
      ok: false,
      error: "unknown-branch",
    });
    const ok = await loadIacDiagram(git, git, parser, "main");
    expect(ok.ok).toBe(true);
  });
});

describe("読めないファイル", () => {
  const bad = 'resource "r" "x" {\n a = \n';

  it("形が崩れたファイルは、前後どちらの側でも使わず、数える", async () => {
    const v = await load({
      base: { "infra/a.tf": bad, "infra/b.tf": 'resource "r" "b" {}' },
      head: { "infra/a.tf": 'resource "r" "a" {}', "infra/b.tf": 'resource "r" "b" {\n x = 1\n}' },
    });
    expect(v.resources.map((r) => r.id)).toEqual(["infra/r.b"]);
    expect(v.notes.unreadableFiles).toBe(1);
  });

  it("1 MB を超えるファイルは、読まず、数える", async () => {
    const big = `# ${"x".repeat(1_000_001)}\nresource "r" "a" {}`;
    const v = await load({ base: { "infra/a.tf": big }, head: { "infra/a.tf": `${big}\n` } });
    expect(v.resources).toEqual([]);
    expect(v.notes.unreadableFiles).toBe(1);
  });

  it("ちょうど 1 MB のファイルは、読む", async () => {
    const body = 'resource "r" "a" {}\n';
    const fill = `#${"x".repeat(1_000_000 - body.length - 2)}\n`;
    const source = fill + body;
    expect(source.length).toBe(1_000_000);
    const v = await load({
      base: { "infra/a.tf": "" },
      head: { "infra/a.tf": source },
    });
    expect(v.resources.map((r) => r.id)).toEqual(["infra/r.a"]);
    expect(v.notes.unreadableFiles).toBe(0);
  });

  it("読み取りの口が null を返すファイルも、読めないファイル", async () => {
    const v = await load(
      {
        base: { "infra/a.tf": 'resource "r" "a" {}' },
        head: { "infra/a.tf": 'resource "r" "a" {\n x=1\n}' },
      },
      { readBranchFile: () => Promise.resolve(null) },
    );
    expect(v.notes.unreadableFiles).toBe(1);
  });
});

describe("上限", () => {
  it("変更したファイルは 300 まで。超えた分は、読めないファイルに入れる", async () => {
    const head: Record<string, string> = {};
    for (let i = 0; i < 305; i += 1)
      head[`infra/f${String(i).padStart(3, "0")}.tf`] = `resource "r" "n${String(i)}" {}`;
    const v = await load({ base: {}, head });
    expect(v.resources).toHaveLength(200);
    expect(v.notes.truncated).toBe(true);
    expect(v.notes.unreadableFiles).toBe(5);
    expect(v.reads).toHaveLength(300);
  });

  it("フォルダーは 20 まで(名前の順)。ほかのフォルダーの変更は、読めないファイルに入れる", async () => {
    const head: Record<string, string> = {};
    for (let i = 0; i < 22; i += 1)
      head[`d${String(i).padStart(2, "0")}/a.tf`] = `resource "r" "a${String(i)}" {}`;
    const v = await load({ base: {}, head });
    expect(new Set(v.resources.map((r) => r.dir)).size).toBe(20);
    expect(v.notes.unreadableFiles).toBe(2);
    expect(v.resources.some((r) => r.dir === "d20" || r.dir === "d21")).toBe(false);
  });

  it("1 つのフォルダーの、変更のないファイルは 50 まで読む", async () => {
    const files: Record<string, string> = { "infra/main.tf": 'resource "r" "m" {}' };
    for (let i = 0; i < 60; i += 1)
      files[`infra/u${String(i).padStart(2, "0")}.tf`] = `resource "r" "u${String(i)}" {}`;
    const { git, reads } = fakeGit({
      base: files,
      head: { ...files, "infra/main.tf": 'resource "r" "m" {\n x = 1\n}' },
    });
    await loadIacDiagram(git, git, parser, undefined);
    expect(reads.filter((r) => /infra\/u\d\d\.tf/.test(r))).toHaveLength(50);
  });

  it("100 ファイルの変更を、3 秒以内に返す", async () => {
    const base: Record<string, string> = {};
    const head: Record<string, string> = {};
    for (let i = 0; i < 100; i += 1) {
      const dir = `mod${String(i % 10)}`;
      const block = (n: number): string =>
        Array.from(
          { length: 5 },
          (_, k) =>
            `resource "aws_s3_bucket" "b${String(i)}_${String(k)}" {\n  bucket = "x-${String(n)}"\n  tags = { A = "1", B = "2" }\n}\n`,
        ).join("\n");
      base[`${dir}/f${String(i)}.tf`] = block(1);
      head[`${dir}/f${String(i)}.tf`] = block(2);
    }
    const started = performance.now();
    const v = await load({ base, head });
    expect(performance.now() - started).toBeLessThan(3000);
    expect(v.resources).toHaveLength(200);
  });
});

describe("注入できる読み手", () => {
  it("読み手が返した、前後のブロックだけで、図を作る(形式に依存しない)", async () => {
    const fake: HclParserPort = {
      parse: () =>
        Promise.resolve({
          blocks: [{ type: "resource", labels: ["aws_vpc", "v"], body: { attrs: [], blocks: [] } }],
        }),
    };
    const { git } = fakeGit({ base: {}, head: { "infra/a.tf": "anything" } });
    const result = await loadIacDiagram(git, git, fake, undefined);
    expect(result.ok && result.value.resources.map((r) => r.id)).toEqual(["infra/aws_vpc.v"]);
  });
});
