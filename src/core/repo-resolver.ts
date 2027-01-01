// 開くフォルダーを決める。`.git` がフォルダーの場合と、作業ツリー(`.git` がファイル)の場合がある。
// 読む場所は、許す範囲の中のフォルダーと、作業ツリーが指し返す元の `.git` だけ(constitution II)。
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { isInside, parseGitFile, parseHead, type HeadInfo, type Problem } from "./repo-layout";
import type { RepoLayoutPort } from "./ports";

/** 開いた場所。`kind` は、`.git` がフォルダーなら `plain`、作業ツリーなら `linked`。 */
export interface RepoLocation {
  readonly root: string;
  readonly name: string;
  readonly kind: "plain" | "linked";
  readonly gitDir: string;
  readonly commonDir: string;
  readonly head: HeadInfo;
}

export type ResolveResult = { ok: true; value: RepoLocation } | { ok: false; error: Problem };

const fail = (error: Problem): ResolveResult => ({ ok: false, error });

/** 範囲のフォルダーを、実パスにする(ないものは捨てる)。 */
export async function realRoots(
  layout: RepoLayoutPort,
  roots: readonly string[],
): Promise<string[]> {
  const real = await Promise.all(
    roots.map((root) => (isAbsolute(root) ? layout.realpath(root) : Promise.resolve(null))),
  );
  return real.filter((root): root is string => root !== null);
}

/** `path` から上へたどって、`.git` のあるフォルダーを探す。`.git` の有無だけを見る(中身は読まない)。 */
export async function findRepoRoot(layout: RepoLayoutPort, path: string): Promise<string | null> {
  const start = isAbsolute(path) && !path.includes("\0") ? await layout.realpath(path) : null;
  let dir = start;
  while (dir !== null) {
    if ((await layout.kindOf(join(dir, ".git"))) !== null) return dir;
    const parent = dirname(dir);
    dir = parent === dir ? null : parent;
  }
  return null;
}

/** 作業ツリーの `.git` ファイルの指す先を、読んでよいか確かめて、元の `.git` を返す。 */
async function resolveLinked(
  layout: RepoLayoutPort,
  root: string,
): Promise<{ gitDir: string; commonDir: string } | Problem> {
  const pointer = parseGitFile((await layout.readSmall(join(root, ".git"))) ?? "");
  if (pointer === null) return "pointer-invalid";
  const gitDir = await layout.realpath(resolve(root, pointer));
  if (gitDir === null) return "pointer-not-visible";
  // 作業ツリーの記録は、元の `.git/worktrees/<名前>`。`commondir` が、元の `.git` を指す
  const common = (await layout.readSmall(join(gitDir, "commondir")))?.trim();
  if (common === undefined || common === "") return "pointer-invalid";
  const commonDir = await layout.realpath(resolve(gitDir, common));
  if (commonDir === null) return "pointer-not-visible";
  if (dirname(gitDir) !== join(commonDir, "worktrees")) return "pointer-invalid";
  // 元の記録が、この作業ツリーを指し返すときだけ認める(別のリポジトリを指すように書き換えた `.git` を止める)
  const back = (await layout.readSmall(join(gitDir, "gitdir")))?.trim();
  const own = await layout.realpath(join(root, ".git"));
  const backReal = back === undefined || back === "" ? null : await layout.realpath(back);
  if (own === null || backReal === null || own !== backReal) return "pointer-invalid";
  return { gitDir, commonDir };
}

/**
 * フォルダー(リポジトリの中のフォルダーでもよい)から、開く場所を決める。
 * `allowed` は、許す範囲の実パス(`realRoots` で作る)。開くフォルダーと、`.git` のあるフォルダーの、両方が範囲の中にあること。
 */
export async function resolveRepo(
  layout: RepoLayoutPort,
  input: string,
  allowed: readonly string[],
): Promise<ResolveResult> {
  if (!isAbsolute(input) || input.includes("\0")) return fail("not-found");
  const real = await layout.realpath(input);
  if (real === null) return fail("not-found");
  if (!allowed.some((a) => isInside(a, real))) return fail("not-allowed");
  const root = await findRepoRoot(layout, real);
  if (root === null) return fail("not-a-repo");
  if (!allowed.some((a) => isInside(a, root))) return fail("not-allowed");

  const entry = await layout.kindOf(join(root, ".git"));
  let gitDir = join(root, ".git");
  let commonDir = gitDir;
  if (entry === "file") {
    const linked = await resolveLinked(layout, root);
    if (typeof linked === "string") return fail(linked);
    ({ gitDir, commonDir } = linked);
  } else if (entry !== "dir") {
    return fail("not-a-repo");
  }
  const head = parseHead((await layout.readSmall(join(gitDir, "HEAD"))) ?? "");
  if (head === null) return fail("not-a-repo");
  const main = basename(commonDir) === ".git" ? dirname(commonDir) : root;
  return {
    ok: true,
    value: {
      root,
      name: basename(main),
      kind: entry === "file" ? "linked" : "plain",
      gitDir,
      commonDir,
      head,
    },
  };
}
