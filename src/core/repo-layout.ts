// リポジトリの置き方の、文字の読み取りと、パスの比べ方。純粋な関数だけ(ファイルは読まない)。
import { isAbsolute, relative, sep } from "node:path";

/** 開けない理由。docs/API.md の `problem` と同じ値。 */
export type Problem =
  "not-found" | "not-a-repo" | "not-allowed" | "pointer-not-visible" | "pointer-invalid";

export const PROBLEMS: readonly Problem[] = [
  "not-found",
  "not-a-repo",
  "not-allowed",
  "pointer-not-visible",
  "pointer-invalid",
];

/** `HEAD` が指すもの。ブランチを指すなら `ref`。特定のコミットを指すなら `sha`(`ref` は null)。 */
export interface HeadInfo {
  readonly ref: string | null;
  readonly sha: string | null;
}

const BRANCH_PREFIX = "refs/heads/";
const SHA = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

/** `.git` ファイルの中の、`gitdir: <パス>` の 1 行から、パスを取る。読めなければ null。 */
export function parseGitFile(text: string): string | null {
  const match = /^gitdir: ([^\r\n]+)\r?\n?$/.exec(text);
  const path = match?.[1]?.trim();
  return path === undefined || path === "" || path.includes("\0") ? null : path;
}

/** `HEAD` の文字を読む。読めなければ null。ブランチ以外の参照を指すときは、`ref` も `sha` も null。 */
export function parseHead(text: string): HeadInfo | null {
  const line = text.trim();
  if (line.startsWith("ref: ")) {
    const target = line.slice("ref: ".length).trim();
    if (!target.startsWith(BRANCH_PREFIX) || target.length === BRANCH_PREFIX.length) {
      return { ref: null, sha: null };
    }
    return { ref: target.slice(BRANCH_PREFIX.length), sha: null };
  }
  return SHA.test(line) ? { ref: null, sha: line } : null;
}

/** 短いコミットの名前(7 文字)。 */
export const shortSha = (sha: string): string => sha.slice(0, 7);

/** `path` が、`root` と同じか、その中にあるか。文字の上の比べ方(シンボリックリンクは、呼ぶ側が解いておく)。 */
export function isInside(root: string, path: string): boolean {
  if (!isAbsolute(root) || !isAbsolute(path)) return false;
  const inside = relative(root, path);
  return (
    inside === "" || (inside !== ".." && !inside.startsWith(`..${sep}`) && !isAbsolute(inside))
  );
}
