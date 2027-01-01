// `git diff` の出力を、行の組(まとまり)にそろえる。ここには、git の起動も、ファイルの読み書きもない。
export type LineKind = "context" | "added" | "removed";
export type DiffView = "diff" | "file";

export interface DiffLine {
  readonly kind: LineKind;
  /** 基準側の行番号。追加の行は null。 */
  readonly oldNo: number | null;
  /** 選んだ側の行番号。削除の行は null。 */
  readonly newNo: number | null;
  readonly text: string;
}

export interface Hunk {
  readonly lines: readonly DiffLine[];
}

/** 画面が止まらないように、返す行を切る数。 */
export const MAX_LINES = 5000;
/** 差分で、変更の前後に付ける、変更のない行の数。 */
export const CONTEXT_LINES = 3;

/** リポジトリの中の相対パスの形か。空、絶対パス、`.` `..` 空の区切り、NUL は、形が正しくない(constitution II)。 */
export function isSafePath(path: string): boolean {
  if (path === "" || path.includes("\0") || path.startsWith("/")) return false;
  return path.split("/").every((s) => s !== "" && s !== "." && s !== "..");
}

const HUNK_HEADER = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/** `git diff` の出力(前後の行を十分に付けたもの)を読む。最初の `@@` より前のヘッダーは読み飛ばす。 */
export function parseUnifiedDiff(raw: string): DiffLine[] {
  const out: DiffLine[] = [];
  let oldNo = 0;
  let newNo = 0;
  let inHunk = false;
  for (const line of raw.split("\n")) {
    const header = HUNK_HEADER.exec(line);
    if (header !== null) {
      oldNo = Number(header[1]);
      newNo = Number(header[2]);
      inHunk = true;
      continue;
    }
    if (!inHunk) continue;
    const text = line.slice(1);
    switch (line[0]) {
      case "+":
        out.push({ kind: "added", oldNo: null, newNo, text });
        newNo += 1;
        break;
      case "-":
        out.push({ kind: "removed", oldNo, newNo: null, text });
        oldNo += 1;
        break;
      case " ":
        out.push({ kind: "context", oldNo, newNo, text });
        oldNo += 1;
        newNo += 1;
        break;
      default:
      // `\ No newline at end of file` や、最後の空の行は、行にしない
    }
  }
  return out;
}

/** 行を、出し方に合わせてまとめる。合わせて MAX_LINES 行までを返し、切ったら truncated を true にする。 */
export function toHunks(
  lines: readonly DiffLine[],
  view: DiffView,
): { hunks: Hunk[]; truncated: boolean } {
  const groups: DiffLine[][] = [];
  if (view === "file") {
    if (lines.length > 0) groups.push([...lines]);
  } else {
    let start = -1;
    let end = -1;
    const flush = (): void => {
      if (start >= 0) groups.push(lines.slice(start, end + 1));
    };
    lines.forEach((l, i) => {
      if (l.kind === "context") return;
      const from = Math.max(0, i - CONTEXT_LINES);
      if (start >= 0 && from <= end + 1) {
        end = Math.min(lines.length - 1, i + CONTEXT_LINES);
        return;
      }
      flush();
      start = from;
      end = Math.min(lines.length - 1, i + CONTEXT_LINES);
    });
    flush();
  }
  let left = MAX_LINES;
  let truncated = false;
  const hunks: Hunk[] = [];
  for (const group of groups) {
    if (left === 0) {
      truncated = true;
      break;
    }
    const kept = group.slice(0, left);
    left -= kept.length;
    if (kept.length < group.length) truncated = true;
    hunks.push({ lines: kept });
  }
  return { hunks, truncated };
}
