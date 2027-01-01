import { describe, expect, it } from "vitest";
import {
  buildChangeTree,
  isSensitivePath,
  mergeChanges,
  parseNameStatus,
  parseNumstat,
  resolveBase,
  type RawChange,
} from "../../src/core/change-tree";

describe("parseNameStatus", () => {
  it("種別とパスを、NUL 区切りから読む", () => {
    expect(parseNameStatus("A\0a.txt\0M\0dir/b.txt\0D\0c.txt\0T\0d.txt\0")).toEqual([
      { status: "added", path: "a.txt" },
      { status: "modified", path: "dir/b.txt" },
      { status: "deleted", path: "c.txt" },
      { status: "modified", path: "d.txt" },
    ]);
  });
  it("空の出力は、空", () => {
    expect(parseNameStatus("")).toEqual([]);
  });
  it("日本語、空白、タブを含むパスを、そのまま読む", () => {
    expect(parseNameStatus("A\0日本 語/a\tb.txt\0")).toEqual([
      { status: "added", path: "日本 語/a\tb.txt" },
    ]);
  });
  it("未知の種別は、更新として扱う", () => {
    expect(parseNameStatus("X\0a\0")).toEqual([{ status: "modified", path: "a" }]);
  });
});

describe("parseNumstat", () => {
  it("行数を読む。文字でないファイルは null", () => {
    expect(parseNumstat("3\t1\ta.txt\0-\t-\timg.png\0")).toEqual([
      { path: "a.txt", additions: 3, deletions: 1 },
      { path: "img.png", additions: null, deletions: null },
    ]);
  });
  it("パスにタブがあっても、最初の 2 つのタブだけで区切る", () => {
    expect(parseNumstat("1\t2\ta\tb.txt\0")).toEqual([
      { path: "a\tb.txt", additions: 1, deletions: 2 },
    ]);
  });
  it("空の出力は、空", () => {
    expect(parseNumstat("")).toEqual([]);
  });
});

describe("mergeChanges", () => {
  it("種別と行数を、パスで結ぶ。行数がなければ null", () => {
    expect(
      mergeChanges(
        [
          { status: "added", path: "a" },
          { status: "deleted", path: "b" },
        ],
        [{ path: "a", additions: 2, deletions: 0 }],
      ),
    ).toEqual([
      { path: "a", status: "added", additions: 2, deletions: 0 },
      { path: "b", status: "deleted", additions: null, deletions: null },
    ]);
  });
});

describe("isSensitivePath", () => {
  it("鍵や認証情報のファイルを、末尾の名前で見分ける", () => {
    for (const p of [
      ".env",
      "a/.env",
      ".env.local",
      "x/.env.production",
      ".netrc",
      ".npmrc",
      ".pgpass",
      "credentials",
      "aws/credentials.json",
      "k.pem",
      "d/k.key",
      "a.p12",
      "a.pfx",
      "a.jks",
      "a.keystore",
      "id_rsa",
      ".ssh/id_rsa.pub",
      "id_dsa",
      "id_ecdsa",
      "id_ed25519",
    ]) {
      expect(isSensitivePath(p), p).toBe(true);
    }
  });
  it("ふつうのファイルは、見分けない", () => {
    for (const p of [
      "env",
      "environment.ts",
      ".envrc.md",
      "src/env.ts",
      "credentials.md",
      "my.pem.txt",
      "monkey",
      "id_rsa_notes_dir/readme.md",
      "a/.env/readme.md",
    ]) {
      expect(isSensitivePath(p), p).toBe(false);
    }
  });
});

describe("resolveBase", () => {
  it("origin/HEAD のブランチが手元にあれば、それを使う", () => {
    expect(resolveBase("develop", ["develop", "main"])).toBe("develop");
  });
  it("origin/HEAD のブランチが手元になければ、main、master の順", () => {
    expect(resolveBase("develop", ["main", "master"])).toBe("main");
    expect(resolveBase(null, ["master", "x"])).toBe("master");
    expect(resolveBase(null, ["main", "master"])).toBe("main");
  });
  it("どれもなければ null", () => {
    expect(resolveBase(null, ["x"])).toBeNull();
    expect(resolveBase("develop", [])).toBeNull();
  });
});

const file = (
  path: string,
  status: RawChange["status"],
  a: number | null,
  d: number | null,
): RawChange => ({
  path,
  status,
  additions: a,
  deletions: d,
});

describe("buildChangeTree", () => {
  it("空なら、合計 0 で、ノードなし", () => {
    expect(buildChangeTree([])).toEqual({
      totals: { files: 0, additions: 0, deletions: 0 },
      nodes: [],
    });
  });
  it("ディレクトリに行数の合計を付け、ディレクトリを先、名前の順に並べる", () => {
    const tree = buildChangeTree([
      file("z.txt", "added", 1, 0),
      file("src/b.ts", "modified", 2, 1),
      file("src/a/x.ts", "deleted", 0, 5),
      file("a.txt", "added", 4, 0),
    ]);
    expect(tree.totals).toEqual({ files: 4, additions: 7, deletions: 6 });
    expect(tree.nodes.map((n) => n.name)).toEqual(["src", "a.txt", "z.txt"]);
    const src = tree.nodes[0];
    expect(src).toMatchObject({ kind: "dir", path: "src", lines: { additions: 2, deletions: 6 } });
    if (src?.kind !== "dir") throw new Error("dir");
    expect(src.children.map((n) => n.path)).toEqual(["src/a", "src/b.ts"]);
    expect(src.children[0]).toMatchObject({ kind: "dir", lines: { additions: 0, deletions: 5 } });
    expect(src.children[1]).toEqual({
      kind: "file",
      name: "b.ts",
      path: "src/b.ts",
      status: "modified",
      lines: { additions: 2, deletions: 1 },
      reason: null,
    });
  });
  it("文字でないファイルは、行数なしで、合計に入れない。ファイルの数には入れる", () => {
    const tree = buildChangeTree([
      file("i.png", "added", null, null),
      file("a.txt", "added", 1, 0),
    ]);
    expect(tree.totals).toEqual({ files: 2, additions: 1, deletions: 0 });
    expect(tree.nodes[0]).toMatchObject({ name: "a.txt" });
    expect(tree.nodes[1]).toMatchObject({ name: "i.png", lines: null, reason: "binary" });
  });
  it("秘密のファイルは、git の行数があっても出さず、合計にも入れない", () => {
    const tree = buildChangeTree([file("d/.env", "added", 9, 9), file("d/a.txt", "added", 1, 2)]);
    expect(tree.totals).toEqual({ files: 2, additions: 1, deletions: 2 });
    const d = tree.nodes[0];
    if (d?.kind !== "dir") throw new Error("dir");
    expect(d.lines).toEqual({ additions: 1, deletions: 2 });
    expect(d.children[1]).toMatchObject({ name: "a.txt" });
    expect(d.children[0]).toMatchObject({ name: ".env", lines: null, reason: "sensitive" });
  });
  it("名前は UTF-16 の順で並べる", () => {
    const tree = buildChangeTree([
      file("b", "added", 0, 0),
      file("B", "added", 0, 0),
      file("あ", "added", 0, 0),
    ]);
    expect(tree.nodes.map((n) => n.name)).toEqual(["B", "b", "あ"]);
  });
});
