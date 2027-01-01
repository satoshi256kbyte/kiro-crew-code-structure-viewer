import type { ChangeStatus } from "./change-tree";
import { isSensitivePath } from "./change-tree";
import { readChanges, selectBranch } from "./change-tree-service";
import { isSafePath, parseUnifiedDiff, toHunks, type DiffView, type Hunk } from "./file-diff";
import type { GitPort } from "./ports";

export interface FileDiffResponse {
  readonly path: string;
  readonly status: ChangeStatus;
  /** 中身を出さない理由。文字でない(binary)か、鍵や認証情報(sensitive)。 */
  readonly reason: "binary" | "sensitive" | null;
  readonly view: DiffView;
  readonly hunks: readonly Hunk[];
  readonly truncated: boolean;
}

export type FileDiffResult =
  | { ok: true; value: FileDiffResponse }
  | { ok: false; error: "invalid-path" | "invalid-view" | "unknown-branch" | "not-changed" };

/**
 * 変更ツリーにあるファイル 1 つの、差分か、ファイル全体を返す。
 * パスは、形の検査と、変更ツリーとの照合を通ったものだけを git に渡す。秘密と、文字でないファイルは、git の差分を読まない。
 */
export async function loadFileDiff(
  git: GitPort,
  requestedRef: string | undefined,
  path: string | undefined,
  requestedView: string | undefined,
): Promise<FileDiffResult> {
  if (path === undefined || !isSafePath(path)) return { ok: false, error: "invalid-path" };
  if (requestedView !== undefined && requestedView !== "diff" && requestedView !== "file") {
    return { ok: false, error: "invalid-view" };
  }
  const view: DiffView = requestedView ?? "diff";
  const selected = await selectBranch(git, requestedRef);
  if (!selected.ok) return selected;
  const { base, branch } = selected;
  if (base === null || branch === null) return { ok: false, error: "not-changed" };
  const change = (await readChanges(git, base, branch)).find((c) => c.path === path);
  if (change === undefined) return { ok: false, error: "not-changed" };

  const head = { path, status: change.status, view } as const;
  if (isSensitivePath(path)) {
    return { ok: true, value: { ...head, reason: "sensitive", hunks: [], truncated: false } };
  }
  if (change.additions === null || change.deletions === null) {
    return { ok: true, value: { ...head, reason: "binary", hunks: [], truncated: false } };
  }
  const { hunks, truncated } = toHunks(
    parseUnifiedDiff(await git.fileDiff(base, branch, path)),
    view,
  );
  return { ok: true, value: { ...head, reason: null, hunks, truncated } };
}
