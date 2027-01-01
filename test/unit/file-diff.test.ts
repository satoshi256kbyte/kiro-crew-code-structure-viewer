import { describe, expect, it } from "vitest";
import {
  CONTEXT_LINES,
  MAX_LINES,
  isSafePath,
  parseUnifiedDiff,
  toHunks,
  type DiffLine,
} from "../../src/core/file-diff";

const HEADER = "diff --git a/a.txt b/a.txt\nindex 1..2 100644\n--- a/a.txt\n+++ b/a.txt\n";

describe("isSafePath", () => {
  it("リポジトリの中の相対パスを通す", () => {
    for (const p of ["a.txt", "src/a.ts", "docs/日本語 ファイル.md", ".env", "-x", "a*b", "a..b"]) {
      expect(isSafePath(p)).toBe(true);
    }
  });
  it("空、絶対パス、.. や . や空の区切り、NUL は断る", () => {
    for (const p of ["", "/etc/passwd", "../x", "a/../b", "a/..", "./a", "a//b", "a/", "a\0b"]) {
      expect(isSafePath(p)).toBe(false);
    }
  });
});

describe("parseUnifiedDiff", () => {
  it("ヘッダーを読み飛ばし、行の種類と、両側の行番号を付ける", () => {
    const raw = `${HEADER}@@ -1,3 +1,4 @@\n a\n-b\n+B\n c\n+d\n`;
    expect(parseUnifiedDiff(raw)).toEqual([
      { kind: "context", oldNo: 1, newNo: 1, text: "a" },
      { kind: "removed", oldNo: 2, newNo: null, text: "b" },
      { kind: "added", oldNo: null, newNo: 2, text: "B" },
      { kind: "context", oldNo: 3, newNo: 3, text: "c" },
      { kind: "added", oldNo: null, newNo: 4, text: "d" },
    ]);
  });
  it("追加のファイルは、すべて追加、削除のファイルは、すべて削除", () => {
    expect(parseUnifiedDiff("--- /dev/null\n+++ b/n\n@@ -0,0 +1,2 @@\n+1\n+2\n")).toEqual([
      { kind: "added", oldNo: null, newNo: 1, text: "1" },
      { kind: "added", oldNo: null, newNo: 2, text: "2" },
    ]);
    expect(parseUnifiedDiff("--- a/n\n+++ /dev/null\n@@ -1,2 +0,0 @@\n-1\n-2\n")).toEqual([
      { kind: "removed", oldNo: 1, newNo: null, text: "1" },
      { kind: "removed", oldNo: 2, newNo: null, text: "2" },
    ]);
  });
  it("`\\ No newline at end of file` は、行にしない", () => {
    const raw = `${HEADER}@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+b\n\\ No newline at end of file\n`;
    expect(parseUnifiedDiff(raw).map((l) => l.text)).toEqual(["a", "b"]);
  });
  it("行の中の `---` や `@@` や、行末の CR を、そのまま残す", () => {
    const raw = `${HEADER}@@ -1,2 +1,2 @@\n--- x\n+@@ y\r\n context\n`;
    expect(parseUnifiedDiff(raw)).toEqual([
      { kind: "removed", oldNo: 1, newNo: null, text: "-- x" },
      { kind: "added", oldNo: null, newNo: 1, text: "@@ y\r" },
      { kind: "context", oldNo: 2, newNo: 2, text: "context" },
    ]);
  });
  it("@@ がなければ(文字でない、変更なし)、空", () => {
    expect(parseUnifiedDiff("")).toEqual([]);
    expect(parseUnifiedDiff(`${HEADER}Binary files differ\n`)).toEqual([]);
  });
  it("@@ のあとの、関数名などの続きを読み飛ばす", () => {
    expect(parseUnifiedDiff("@@ -5 +7 @@ function f()\n a\n")).toEqual([
      { kind: "context", oldNo: 5, newNo: 7, text: "a" },
    ]);
  });
});

function lines(n: number, changed: number[]): DiffLine[] {
  return Array.from({ length: n }, (_, i) => {
    const no = i + 1;
    return changed.includes(no)
      ? { kind: "added" as const, oldNo: null, newNo: no, text: `l${String(no)}` }
      : { kind: "context" as const, oldNo: no, newNo: no, text: `l${String(no)}` };
  });
}
const numbers = (h: { lines: readonly DiffLine[] }[]): number[][] =>
  h.map((x) => x.lines.map((l) => l.newNo ?? 0));

describe("toHunks", () => {
  it("file は、すべての行を 1 つのまとまりにする", () => {
    const r = toHunks(lines(10, [5]), "file");
    expect(r.truncated).toBe(false);
    expect(r.hunks).toHaveLength(1);
    expect(r.hunks[0]?.lines).toHaveLength(10);
  });
  it("diff は、変更の前後 3 行までを出し、離れた所は、別のまとまりにする", () => {
    expect(CONTEXT_LINES).toBe(3);
    const r = toHunks(lines(30, [3, 28]), "diff");
    expect(numbers(r.hunks)).toEqual([
      [1, 2, 3, 4, 5, 6],
      [25, 26, 27, 28, 29, 30],
    ]);
  });
  it("前後の行が、ちょうど続くときは、1 つにまとめる", () => {
    // 3 と 10: 3 の後ろは 6 まで、10 の前は 7 から。6 と 7 は続くので 1 つ
    expect(toHunks(lines(20, [3, 10]), "diff").hunks).toHaveLength(1);
    // 3 と 11: 6 と 8 の間に 7 が空く
    expect(toHunks(lines(20, [3, 11]), "diff").hunks).toHaveLength(2);
  });
  it("変更がなければ、まとまりは空(file も、行がなければ空)", () => {
    expect(toHunks(lines(5, []), "diff")).toEqual({ hunks: [], truncated: false });
    expect(toHunks([], "file")).toEqual({ hunks: [], truncated: false });
  });
  it("5,000 行で切り、切ったことを知らせる。ちょうど 5,000 行なら、切らない", () => {
    expect(MAX_LINES).toBe(5000);
    const cut = toHunks(lines(5001, [1]), "file");
    expect(cut.truncated).toBe(true);
    expect(cut.hunks[0]?.lines).toHaveLength(5000);
    const exact = toHunks(lines(5000, [1]), "file");
    expect(exact.truncated).toBe(false);
    expect(exact.hunks[0]?.lines).toHaveLength(5000);
  });
  it("diff の切りは、まとまりをまたいでも、合わせて 5,000 行", () => {
    const all = lines(
      20000,
      Array.from({ length: 10000 }, (_, i) => i * 2 + 1),
    );
    const r = toHunks(all, "diff");
    expect(r.truncated).toBe(true);
    expect(r.hunks.reduce((n, h) => n + h.lines.length, 0)).toBe(5000);
  });
});
