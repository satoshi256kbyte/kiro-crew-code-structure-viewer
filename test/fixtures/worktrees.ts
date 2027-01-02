// 作業ツリー(git worktree)のテスト用の、小さなリポジトリを作る。テストのコードだけが使う(製品のコードは、対象に書かない)。
//
// <root>/main         : test/fixtures/change-tree.ts のリポジトリ(HEAD は feature/tree)。元のリポジトリ
// <root>/wt-docs      : 作業ツリー。feature/docs を開いている
// <root>/wt-metrics   : 作業ツリー。feature/metrics を開いている。作業中の coverage.xml は、コミットと違う(85% → 95%)
// <root>/wt-detached  : 作業ツリー。main のコミットを、ブランチなしで開いている(切り離し)
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildChangeTreeRepo, git } from "./change-tree.ts";

export interface WorktreeFixture {
  readonly root: string;
  readonly main: string;
  readonly docs: string;
  readonly metrics: string;
  readonly detached: string;
  /** 切り離した作業ツリーの、短いコミットの名前(7 文字)。 */
  readonly detachedSha: string;
}

export function buildWorktreeFixture(root: string): WorktreeFixture {
  const main = join(root, "main");
  buildChangeTreeRepo(main);
  const docs = join(root, "wt-docs");
  const metrics = join(root, "wt-metrics");
  const detached = join(root, "wt-detached");
  git(main, "worktree", "add", "-q", docs, "feature/docs");
  git(main, "worktree", "add", "-q", metrics, "feature/metrics");
  git(main, "worktree", "add", "-q", "--detach", detached, "main");
  const report = join(metrics, "coverage.xml");
  writeFileSync(report, readFileSync(report, "utf8").replaceAll("0.85", "0.95"));
  const detachedSha = git(detached, "rev-parse", "--short=7", "HEAD").trim();
  return { root, main, docs, metrics, detached, detachedSha };
}

/** 元のリポジトリを、別の名前にする(コンテナに、元のリポジトリを渡していない状態を作る)。新しい場所を返す。 */
export function hideMainRepo(fixture: WorktreeFixture): string {
  const hidden = join(fixture.root, "hidden-main");
  renameSync(fixture.main, hidden);
  return hidden;
}

/** 作業ツリーの `.git` ファイルを、別のリポジトリを指すように書き換える。書き換えた作業ツリーの場所を返す。 */
export function pointElsewhere(fixture: WorktreeFixture, victim: string): string {
  const forged = join(fixture.root, "wt-forged");
  git(fixture.main, "worktree", "add", "-q", "--detach", forged, "main");
  writeFileSync(join(forged, ".git"), `gitdir: ${join(victim, ".git")}\n`);
  return forged;
}
