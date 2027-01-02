import { isSensitivePath, type ChangeStatus } from "./change-tree";
import { readChanges, selectBranch } from "./change-tree-service";
import { mapLimit } from "./map-limit";
import { MAX_REPORT_CHARS, SOURCES, languageOfPath, type ReportSource } from "./metric-catalog";
import {
  changedCode,
  judgeFreshness,
  toEntry,
  type FreshnessBasis,
  type FreshnessEntry,
} from "./freshness";
import { bindReport, parseReport, type ReportValues } from "./metric-reports";
import {
  LANGUAGES,
  REPORT_METRICS,
  type FileMetricId,
  type Language,
  type ReportMetricId,
} from "./metrics";
import type { FreshnessOptions, GitPort, WorkTreePort } from "./ports";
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
  /** 読めたレポートのうち、古いかもしれないもの(docs/成果物の鮮度の判定.md)。 */
  readonly freshness: readonly FreshnessEntry[];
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
  freshness: FreshnessOptions = {},
): Promise<MetricsResult> {
  const selected = await selectBranch(git, requestedRef);
  if (!selected.ok) return selected;
  const { base, branch } = selected;
  if (branch === null || base === null) {
    return {
      ok: true,
      value: { branch, base, files: [], unavailable: [], freshness: [], notes: EMPTY_NOTES },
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

  /** 探すパスを順に読み、最初に読めたレポートの数字と、どこから読んだかを返す。 */
  const firstReadable = async (
    source: ReportSource,
    candidates: (path: string) => Promise<(string | null)[]>,
  ): Promise<{ values: ReportValues; path: string; fromWork: boolean } | null> => {
    for (const path of source.paths) {
      const texts = await candidates(path);
      for (const [index, text] of texts.entries()) {
        if (text === null) continue;
        const values = parseReport(text, source.parsers);
        // 候補の先頭は、編集中のときだけ、作業中のフォルダー
        if (values !== null) return { values, path, fromWork: editing && index === 0 };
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
  const headFound = new Map<string, { path: string; fromWork: boolean }>();
  await Promise.all(
    SOURCES.filter((s) => present.includes(s.language)).map(async (source) => {
      const paths = kept.filter((f) => f.language === source.language).map((f) => f.path);
      const [head, baseValues] = await Promise.all([
        firstReadable(source, headCandidates),
        firstReadable(source, async (path) => [await readBase(path)]),
      ]);
      if (head !== null) {
        headFound.set(`${source.language}:${source.metric}`, {
          path: head.path,
          fromWork: head.fromWork,
        });
      }
      bound.set(`${source.language}:${source.metric}`, {
        head: head === null ? null : bindReport(head.values, paths),
        base: baseValues === null ? null : bindReport(baseValues.values, paths),
        zero: source.absentIsZero === true,
      });
    }),
  );

  const unavailable = present.flatMap((language) =>
    REPORT_METRICS.filter((metric) => bound.get(`${language}:${metric}`)?.head === null).map(
      (metric) => ({ language, metric }),
    ),
  );
  const freshnessEntries = await judgeReports({
    options: freshness,
    branch,
    files: kept,
    present,
    bound,
    headFound,
  });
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
      freshness: freshnessEntries,
      notes: { truncated: targets.length > MAX_FILES },
    },
  };
}

interface JudgeContext {
  readonly options: FreshnessOptions;
  readonly branch: string;
  readonly files: readonly { path: string; language: Language; status: ChangeStatus }[];
  readonly present: readonly Language[];
  readonly bound: ReadonlyMap<string, { head: Map<string, number> | null }>;
  readonly headFound: ReadonlyMap<string, { path: string; fromWork: boolean }>;
}

/**
 * 読めたレポートが、古いかもしれないかを決める(docs/成果物の鮮度の判定.md)。時刻は、作業中のフォルダーの更新時刻か、コミットの時刻。
 * 更新時刻は、全部のパスを 1 回で読み、コミットの時刻は、レポートごと、コードの組ごとに 1 回で読む(ファイルごとに呼ばない)。
 */
async function judgeReports(ctx: JudgeContext): Promise<FreshnessEntry[]> {
  const { options, branch, files, present, bound, headFound } = ctx;
  const { fileTimes, commitTimes } = options;
  const now = options.now ?? Date.now();
  const jobs = present.flatMap((language) =>
    REPORT_METRICS.flatMap((metric) => {
      const key = `${language}:${metric}`;
      const found = headFound.get(key);
      const source = SOURCES.find((s) => s.language === language && s.metric === metric);
      const code = changedCode(files, language, metric);
      return found === undefined || source === undefined || code.length === 0
        ? []
        : [{ language, metric, key, found, code, listsAll: source.listsAllFiles === true }];
    }),
  );
  if (jobs.length === 0) return [];

  // 作業中のフォルダーから読んだレポートと、そのコードの更新時刻は、1 回でまとめて読む
  const worked = jobs.filter((j) => j.found.fromWork);
  const workTimes =
    fileTimes === undefined || worked.length === 0
      ? new Map<string, number>()
      : await fileTimes.workFileTimes([
          ...new Set(worked.flatMap((j) => [j.found.path, ...j.code])),
        ]);
  const commitCache = new Map<string, Promise<number | null>>();
  const commitTime = (paths: readonly string[]): Promise<number | null> => {
    const id = paths.join("\0");
    let time = commitCache.get(id);
    if (time === undefined) {
      time =
        commitTimes === undefined
          ? Promise.resolve(null)
          : commitTimes.lastCommitTime(branch, paths);
      commitCache.set(id, time);
    }
    return time;
  };

  const entries = await Promise.all(
    jobs.map(async (job): Promise<FreshnessEntry | null> => {
      const basis: FreshnessBasis = job.found.fromWork ? "modified" : "committed";
      let reportAt: number | null;
      let sourceAt: number | null;
      if (basis === "modified") {
        if (fileTimes === undefined) return null;
        reportAt = workTimes.get(job.found.path) ?? null;
        const times = job.code.flatMap((p) => (workTimes.has(p) ? [workTimes.get(p) ?? 0] : []));
        sourceAt = times.length === 0 ? null : Math.max(...times);
      } else {
        if (commitTimes === undefined) return null;
        [reportAt, sourceAt] = await Promise.all([
          commitTime([job.found.path]),
          commitTime(job.code),
        ]);
      }
      const head = bound.get(job.key)?.head;
      const covered =
        job.listsAll && head !== null && head !== undefined
          ? job.code.some((p) => head.has(p))
          : null;
      const state = judgeFreshness({ basis, now, reportAt, sourceAt, covered });
      return state === null || reportAt === null
        ? null
        : toEntry({
            language: job.language,
            metric: job.metric,
            state,
            report: job.found.path,
            basis,
            reportAt,
            sourceAt,
          });
    }),
  );
  return entries.filter((e): e is FreshnessEntry => e !== null);
}
