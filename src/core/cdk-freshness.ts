// `cdk.out` が、アプリのコードの変更より前に作られたようかを決める(docs/成果物の鮮度の判定.md の「`cdk.out`」)。
// 時刻は、口(ポート)から読む。ここには、ファイルの読み書きも、外部コマンドもない(constitution I)。
import type { ChangeStatus } from "./change-tree";
import {
  behindSeconds,
  cdkSourcePaths,
  judgeFreshness,
  type CdkOutStale,
  type FreshnessBasis,
} from "./freshness";
import type { FreshnessOptions } from "./ports";

export interface CdkOutCheck {
  readonly options: FreshnessOptions;
  readonly branch: string;
  /** 選んだブランチで変えたファイル。 */
  readonly changes: readonly { path: string; status: ChangeStatus }[];
  /** アプリのフォルダー(直下は空文字)と、出力先。 */
  readonly appDir: string;
  readonly out: string;
  /** 読んだテンプレートのパス。 */
  readonly templates: readonly string[];
  /** 作業中のフォルダーから読んだとき true。 */
  readonly fromWork: boolean;
}

/** 古いかもしれないとき、その知らせ。迷うとき、時刻が取れないときは null。 */
export async function judgeCdkOut(check: CdkOutCheck): Promise<CdkOutStale | null> {
  const { options, branch, appDir, out, templates, fromWork } = check;
  const code = cdkSourcePaths(check.changes, appDir, out);
  if (code.length === 0 || templates.length === 0) return null;
  const basis: FreshnessBasis = fromWork ? "modified" : "committed";
  let outAt: number | null;
  let sourceAt: number | null;
  if (basis === "modified") {
    if (options.fileTimes === undefined) return null;
    const times = await options.fileTimes.workFileTimes([...templates, ...code]);
    const newest = (paths: readonly string[]): number | null => {
      const found = paths.flatMap((p) => (times.has(p) ? [times.get(p) ?? 0] : []));
      return found.length === 0 ? null : Math.max(...found);
    };
    outAt = newest(templates);
    sourceAt = newest(code);
  } else {
    if (options.commitTimes === undefined) return null;
    [outAt, sourceAt] = await Promise.all([
      options.commitTimes.lastCommitTime(branch, templates),
      options.commitTimes.lastCommitTime(branch, code),
    ]);
  }
  const now = options.now ?? Date.now();
  if (outAt === null || sourceAt === null) return null;
  if (judgeFreshness({ basis, now, reportAt: outAt, sourceAt, covered: null }) !== "stale") {
    return null;
  }
  return {
    dir: appDir === "" ? "." : appDir,
    out,
    basis,
    outAt: new Date(outAt).toISOString(),
    sourceAt: new Date(sourceAt).toISOString(),
    behindSeconds: behindSeconds(outAt, sourceAt) ?? 0,
  };
}
