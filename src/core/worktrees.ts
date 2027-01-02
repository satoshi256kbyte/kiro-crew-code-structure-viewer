// 作業ツリーの一覧。元の `.git` の、`HEAD` と `worktrees/*` を読んで作る(`git worktree` は使わない)。
import { basename, dirname, join } from "node:path";
import { isInside, parseHead, shortSha, type HeadInfo, type Problem } from "./repo-layout";
import { findRepoRoot, resolveRepo, type RepoLocation } from "./repo-resolver";
import type { RepoLayoutPort } from "./ports";

export interface WorktreeEntry {
  /** フォルダーの絶対パス。 */
  readonly id: string;
  readonly name: string;
  readonly main: boolean;
  readonly ref: string | null;
  /** 切り離しのときの、短いコミットの名前。 */
  readonly detached: string | null;
  /** サーバーが開けるか。範囲の外と、消えたフォルダーは false。 */
  readonly selectable: boolean;
}

export interface WorktreeGroup {
  readonly name: string;
  readonly worktrees: readonly WorktreeEntry[];
}

export interface CurrentWorktree {
  readonly id: string;
  readonly repo: string;
  readonly name: string;
  readonly kind: "plain" | "linked";
  readonly ref: string | null;
  readonly detached: string | null;
}

export interface WorktreesResponse {
  readonly current: CurrentWorktree | null;
  readonly repos: readonly WorktreeGroup[];
  readonly problem: Problem | null;
}

/** 一覧に出す作業ツリーの数の上限(1 つのリポジトリあたり)。 */
export const MAX_WORKTREES = 100;
/** 範囲のフォルダーの直下を見て、グループにするリポジトリの数の上限。 */
export const MAX_DISCOVERED = 50;

const detachedOf = (head: HeadInfo): string | null =>
  head.ref === null && head.sha !== null ? shortSha(head.sha) : null;

const byName = (a: WorktreeEntry, b: WorktreeEntry): number =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : 0;

/** 元のリポジトリの、作業ツリーの一覧(メインの作業ツリーが先、残りは名前の順)。 */
export async function listWorktrees(
  layout: RepoLayoutPort,
  commonDir: string,
  allowed: readonly string[],
): Promise<WorktreeGroup> {
  const mainDir = basename(commonDir) === ".git" ? dirname(commonDir) : null;
  const entryFor = async (
    dir: string,
    headText: string | null,
    main: boolean,
  ): Promise<WorktreeEntry | null> => {
    const head = parseHead(headText ?? "");
    if (head === null) return null;
    const real = await layout.realpath(dir);
    const exists = real !== null && (await layout.kindOf(join(real, ".git"))) !== null;
    return {
      id: real ?? dir,
      name: basename(dir),
      main,
      ref: head.ref,
      detached: detachedOf(head),
      selectable: exists && allowed.some((a) => isInside(a, real)),
    };
  };
  const linkedNames = (await layout.listDirs(join(commonDir, "worktrees"))).slice(0, MAX_WORKTREES);
  const linked = await Promise.all(
    linkedNames.map(async (name) => {
      const record = join(commonDir, "worktrees", name);
      const pointer = (await layout.readSmall(join(record, "gitdir")))?.trim();
      if (pointer === undefined || pointer === "") return null;
      return entryFor(dirname(pointer), await layout.readSmall(join(record, "HEAD")), false);
    }),
  );
  const main =
    mainDir === null
      ? null
      : await entryFor(mainDir, await layout.readSmall(join(commonDir, "HEAD")), true);
  const worktrees = [
    ...(main === null ? [] : [main]),
    ...linked.filter((e): e is WorktreeEntry => e !== null).sort(byName),
  ];
  return { name: basename(mainDir ?? dirname(commonDir)), worktrees };
}

/** 範囲のフォルダーと、その直下のフォルダーのうち、リポジトリのものを、元のリポジトリごとにまとめる。`skip` の元の `.git` のグループは除く。 */
export async function discoverGroups(
  layout: RepoLayoutPort,
  allowed: readonly string[],
  skip: string,
): Promise<WorktreeGroup[]> {
  const candidates = new Set<string>();
  for (const root of allowed) {
    candidates.add(root);
    for (const name of await layout.listDirs(root)) candidates.add(join(root, name));
  }
  const commons = new Map<string, WorktreeGroup>();
  let seen = 0;
  for (const dir of candidates) {
    if (seen >= MAX_DISCOVERED) break;
    if ((await findRepoRoot(layout, dir)) !== dir) continue;
    seen += 1;
    const found = await resolveRepo(layout, dir, allowed);
    if (!found.ok || found.value.commonDir === skip || commons.has(found.value.commonDir)) continue;
    commons.set(found.value.commonDir, await listWorktrees(layout, found.value.commonDir, allowed));
  }
  return [...commons.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/** 開いた場所の一覧。開いたリポジトリのグループが先、範囲の中のほかのリポジトリが続く。 */
export async function buildWorktrees(
  layout: RepoLayoutPort,
  location: RepoLocation,
  allowed: readonly string[],
): Promise<WorktreesResponse> {
  const own = await listWorktrees(layout, location.commonDir, allowed);
  const others = await discoverGroups(layout, allowed, location.commonDir);
  return {
    current: {
      id: location.root,
      repo: own.name,
      name: basename(location.root),
      kind: location.kind,
      ref: location.head.ref,
      detached: detachedOf(location.head),
    },
    repos: [own, ...others],
    problem: null,
  };
}

/** 開けないとき。一覧は空で、理由だけを返す。 */
export const problemWorktrees = (problem: Problem): WorktreesResponse => ({
  current: null,
  repos: [],
  problem,
});

/** `ref` をチェックアウトしている作業ツリーのフォルダー(開けるものだけ)。`prefer` は、あれば先に選ぶ。なければ null。 */
export function checkedOutAt(group: WorktreeGroup, ref: string, prefer: string): string | null {
  const hits = group.worktrees.filter((w) => w.ref === ref && w.selectable);
  return (hits.find((w) => w.id === prefer) ?? hits[0])?.id ?? null;
}
