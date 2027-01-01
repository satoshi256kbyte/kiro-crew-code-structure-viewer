import { isSensitivePath } from "./change-tree";
import { readChanges, selectBranch } from "./change-tree-service";
import {
  LANGUAGES,
  MAX_REPORT_CHARS,
  SOURCES,
  languageOfPath,
  type Language,
  type ReportSource,
} from "./metric-catalog";
import { bindReport, parseReport, type ReportValues } from "./metric-reports";
import { FILE_METRICS, type FileMetricId } from "./metrics";
import type { GitPort, WorkTreePort } from "./ports";

/** 返すファイルの数の上限。超えたら、先頭から残す。 */
export const MAX_FILES = 300;

export interface MetricValue {
  /** 選んだブランチの数字。取れないとき null。 */
  readonly head: number | null;
  /** 基準から分かれたところの数字。取れないとき null。 */
  readonly base: number | null;
}

export interface FileMetrics {
  readonly path: string;
  readonly language: Language;
  readonly metrics: Readonly<Record<FileMetricId, MetricValue>>;
}

export interface UnavailableMetric {
  readonly language: Language;
  readonly metric: FileMetricId;
}

export interface MetricsResponse {
  readonly branch: string | null;
  readonly base: string | null;
  readonly files: readonly FileMetrics[];
  readonly unavailable: readonly UnavailableMetric[];
  readonly notes: { readonly truncated: boolean };
}

export type MetricsResult =
  { ok: true; value: MetricsResponse } | { ok: false; error: "unknown-branch" };

const EMPTY_NOTES = { truncated: false } as const;

/** 大きすぎる文字は、ないのと同じにする。 */
const limited = (text: string | null): string | null =>
  text === null || text.length > MAX_REPORT_CHARS ? null : text;

/**
 * 選んだブランチの、変更したファイルの、カバレッジと複雑度を返す。既存のレポートを読むだけで、テストもツールも動かさない。
 * 読むパスは、src/core/metric-catalog.ts の決まったものだけ。
 */
export async function loadMetrics(
  git: GitPort,
  workTree: WorkTreePort,
  requestedRef: string | undefined,
): Promise<MetricsResult> {
  const selected = await selectBranch(git, requestedRef);
  if (!selected.ok) return selected;
  const { base, branch } = selected;
  if (branch === null || base === null) {
    return {
      ok: true,
      value: { branch, base, files: [], unavailable: [], notes: EMPTY_NOTES },
    };
  }

  const changes = await readChanges(git, base, branch);
  const targets = changes
    .filter((c) => c.status !== "deleted" && c.additions !== null && !isSensitivePath(c.path))
    .flatMap((c) => {
      const language = languageOfPath(c.path);
      return language === null ? [] : [{ path: c.path, language }];
    })
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const files = targets.slice(0, MAX_FILES);

  // 編集中のブランチだけ、作業中のフォルダーを読む(別のブランチの数字を混ぜない)
  const editing = (await git.currentBranch()) === branch;
  const workTexts = new Map<string, Promise<string | null>>();
  const headTexts = new Map<string, Promise<string | null>>();
  const baseTexts = new Map<string, Promise<string | null>>();
  const readOnce = (
    cache: Map<string, Promise<string | null>>,
    path: string,
    read: () => Promise<string | null>,
  ): Promise<string | null> => {
    let text = cache.get(path);
    if (text === undefined) {
      text = read().then(limited);
      cache.set(path, text);
    }
    return text;
  };
  const headCandidates = async (path: string): Promise<(string | null)[]> => {
    const work = editing
      ? await readOnce(workTexts, path, () => workTree.readWorkFile(path))
      : null;
    const committed = await readOnce(headTexts, path, () => git.readBranchFile(branch, path));
    return [work, committed];
  };
  const readBase = (path: string): Promise<string | null> =>
    readOnce(baseTexts, path, () => git.readBaseFile(base, branch, path));

  /** 探すパスを順に読み、最初に読めたレポートの数字を返す。 */
  const firstReadable = async (
    source: ReportSource,
    candidates: (path: string) => Promise<(string | null)[]>,
  ): Promise<ReportValues | null> => {
    for (const path of source.paths) {
      for (const text of await candidates(path)) {
        if (text === null) continue;
        const values = parseReport(text, source.parsers);
        if (values !== null) return values;
      }
    }
    return null;
  };

  const present = LANGUAGES.filter((l) => files.some((f) => f.language === l));
  const bound = new Map<string, { head: Map<string, number> | null; base: Map<string, number> }>();
  await Promise.all(
    SOURCES.filter((s) => present.includes(s.language)).map(async (source) => {
      const paths = files.filter((f) => f.language === source.language).map((f) => f.path);
      const [head, baseValues] = await Promise.all([
        firstReadable(source, headCandidates),
        firstReadable(source, async (path) => [await readBase(path)]),
      ]);
      bound.set(`${source.language}:${source.metric}`, {
        head: head === null ? null : bindReport(head, paths),
        base: baseValues === null ? new Map<string, number>() : bindReport(baseValues, paths),
      });
    }),
  );

  const unavailable = present.flatMap((language) =>
    FILE_METRICS.filter((metric) => bound.get(`${language}:${metric}`)?.head === null).map(
      (metric) => ({ language, metric }),
    ),
  );
  return {
    ok: true,
    value: {
      branch,
      base,
      files: files.map(({ path, language }) => ({
        path,
        language,
        metrics: Object.fromEntries(
          FILE_METRICS.map((metric) => {
            const found = bound.get(`${language}:${metric}`);
            return [
              metric,
              { head: found?.head?.get(path) ?? null, base: found?.base.get(path) ?? null },
            ];
          }),
        ) as Record<FileMetricId, MetricValue>,
      })),
      unavailable,
      notes: { truncated: targets.length > MAX_FILES },
    },
  };
}
