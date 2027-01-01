import { isSensitivePath, type ChangeStatus } from "./change-tree";
import { readChanges, selectBranch } from "./change-tree-service";
import { mapLimit } from "./map-limit";
import { MAX_REPORT_CHARS, SOURCES, languageOfPath, type ReportSource } from "./metric-catalog";
import { bindReport, parseReport, type ReportValues } from "./metric-reports";
import {
  LANGUAGES,
  REPORT_METRICS,
  type FileMetricId,
  type Language,
  type ReportMetricId,
} from "./metrics";
import type { GitPort, WorkTreePort } from "./ports";
import { readTodoCount } from "./todos";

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
  /** 変更の種類。削除は、TODO の基準が 1 以上のものだけが入る(TODO だけの例外)。 */
  readonly status: ChangeStatus;
  readonly language: Language;
  readonly metrics: Readonly<Record<FileMetricId, MetricValue>>;
}

export interface UnavailableMetric {
  readonly language: Language;
  readonly metric: ReportMetricId;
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

/** TODO を数える、同時に読むファイルの数。 */
const TODO_CONCURRENCY = 8;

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
    // 削除したファイルは、TODO の減りを見せるためだけに、いったん入れる(あとで、基準の数が 1 以上のものだけ残す)
    .filter((c) => c.additions !== null && !isSensitivePath(c.path))
    .flatMap((c) => {
      const language = languageOfPath(c.path);
      return language === null ? [] : [{ path: c.path, language, status: c.status }];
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

  // 削除したファイルは、レポートを読まない(TODO 以外の指標は出さない)
  const kept = files.filter((f) => f.status !== "deleted");
  const present = LANGUAGES.filter((l) => kept.some((f) => f.language === l));
  // 読めたレポートの、ファイルごとの数字。レポートが読めなければ null
  const bound = new Map<
    string,
    { head: Map<string, number> | null; base: Map<string, number> | null; zero: boolean }
  >();
  await Promise.all(
    SOURCES.filter((s) => present.includes(s.language)).map(async (source) => {
      const paths = kept.filter((f) => f.language === source.language).map((f) => f.path);
      const [head, baseValues] = await Promise.all([
        firstReadable(source, headCandidates),
        firstReadable(source, async (path) => [await readBase(path)]),
      ]);
      bound.set(`${source.language}:${source.metric}`, {
        head: head === null ? null : bindReport(head, paths),
        base: baseValues === null ? null : bindReport(baseValues, paths),
        zero: source.absentIsZero === true,
      });
    }),
  );

  const unavailable = present.flatMap((language) =>
    REPORT_METRICS.filter((metric) => bound.get(`${language}:${metric}`)?.head === null).map(
      (metric) => ({ language, metric }),
    ),
  );
  // TODO は、レポートでなく、基準と先頭の、コミット済みの文字から数える(追加したファイルの基準は、読まず 0)
  // 削除したファイルの先頭は、読まず 0
  const todos = await mapLimit(files, TODO_CONCURRENCY, async (file): Promise<MetricValue> => {
    const [headText, baseText] = await Promise.all([
      file.status === "deleted" ? Promise.resolve("") : git.readBranchFile(branch, file.path),
      file.status === "added" ? Promise.resolve("") : git.readBaseFile(base, branch, file.path),
    ]);
    return { head: readTodoCount(headText), base: readTodoCount(baseText) };
  });
  // 削除したファイルは、基準の TODO が 1 以上のものだけ返す
  const shown = files.flatMap((file, index) => {
    const todo = todos[index] ?? { head: null, base: null };
    return file.status === "deleted" && (todo.base === null || todo.base < 1)
      ? []
      : [{ file, todo }];
  });

  return {
    ok: true,
    value: {
      branch,
      base,
      files: shown.map(({ file: { path, language, status }, todo }) => ({
        path,
        language,
        status,
        metrics: {
          ...(Object.fromEntries(
            REPORT_METRICS.map((metric) => {
              const found = bound.get(`${language}:${metric}`);
              const pick = (values: Map<string, number> | null | undefined): number | null =>
                values === null || values === undefined
                  ? null
                  : (values.get(path) ?? (found?.zero === true ? 0 : null));
              // 削除したファイルには、レポートの指標を出さない
              if (status === "deleted") return [metric, { head: null, base: null }];
              // 追加したファイルは、基準にないので、基準の数字は不明(0 にしない)
              return [
                metric,
                { head: pick(found?.head), base: status === "added" ? null : pick(found?.base) },
              ];
            }),
          ) as Record<ReportMetricId, MetricValue>),
          todo,
        },
      })),
      unavailable,
      notes: { truncated: targets.length > MAX_FILES },
    },
  };
}
