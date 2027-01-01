import {
  buildChangeTree,
  mergeChanges,
  parseNameStatus,
  parseNumstat,
  resolveBase,
  type ChangeTree,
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

/** 見るブランチを決め、基準ブランチとの差を、ツリーにして返す。ブランチ名は、一覧にあるものだけを git に渡す。 */
export async function loadChangeTree(
  git: GitPort,
  repo: string,
  requested: string | undefined,
): Promise<LoadResult> {
  const branches = await git.listBranches();
  const base = resolveBase(await git.originHead(), branches);
  let branch: string | null;
  if (requested !== undefined) {
    if (!branches.includes(requested)) return { ok: false, error: "unknown-branch" };
    branch = requested;
  } else {
    const current = await git.currentBranch();
    branch =
      [current, base, branches[0]].find(
        (b) => b !== null && b !== undefined && branches.includes(b),
      ) ?? null;
  }
  if (branch === null || base === null) {
    return { ok: true, value: { repo, branches, branch, base, changes: null } };
  }
  const { nameStatus, numstat } = await git.diff(base, branch);
  const changes = buildChangeTree(mergeChanges(parseNameStatus(nameStatus), parseNumstat(numstat)));
  return { ok: true, value: { repo, branches, branch, base, changes } };
}
