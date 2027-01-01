import {
  buildChangeTree,
  mergeChanges,
  parseNameStatus,
  parseNumstat,
  resolveBase,
  type ChangeTree,
  type RawChange,
} from "./change-tree";
import type { GitPort } from "./ports";

export interface ChangeTreeResponse {
  readonly repo: string;
  readonly branches: readonly string[];
  readonly branch: string | null;
  readonly base: string | null;
  readonly changes: ChangeTree | null;
}

export type LoadResult =
  { ok: true; value: ChangeTreeResponse } | { ok: false; error: "unknown-branch" };

export type SelectResult =
  | {
      ok: true;
      branches: string[];
      base: string | null;
      /** ブランチがない(コミットがない)ときは null。 */
      branch: string | null;
    }
  | { ok: false; error: "unknown-branch" };

/** 見るブランチと、基準ブランチを決める。ブランチ名は、手元のブランチの一覧にあるものだけを受ける。 */
export async function selectBranch(
  git: GitPort,
  requested: string | undefined,
): Promise<SelectResult> {
  const branches = await git.listBranches();
  const base = resolveBase(await git.originHead(), branches);
  if (requested !== undefined) {
    if (!branches.includes(requested)) return { ok: false, error: "unknown-branch" };
    return { ok: true, branches, base, branch: requested };
  }
  const current = await git.currentBranch();
  const branch =
    [current, base, branches[0]].find(
      (b) => b !== null && b !== undefined && branches.includes(b),
    ) ?? null;
  return { ok: true, branches, base, branch };
}

/** 基準ブランチから分かれたところから、ブランチの先頭までの変更を、種別と行数つきで返す。 */
export async function readChanges(
  git: GitPort,
  base: string,
  branch: string,
): Promise<RawChange[]> {
  const { nameStatus, numstat } = await git.diff(base, branch);
  return mergeChanges(parseNameStatus(nameStatus), parseNumstat(numstat));
}

/** 見るブランチを決め、基準ブランチとの差を、ツリーにして返す。 */
export async function loadChangeTree(
  git: GitPort,
  repo: string,
  requested: string | undefined,
): Promise<LoadResult> {
  const selected = await selectBranch(git, requested);
  if (!selected.ok) return selected;
  const { branches, base, branch } = selected;
  if (branch === null || base === null) {
    return { ok: true, value: { repo, branches, branch, base, changes: null } };
  }
  const changes = buildChangeTree(await readChanges(git, base, branch));
  return { ok: true, value: { repo, branches, branch, base, changes } };
}
