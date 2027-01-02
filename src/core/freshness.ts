// 成果物(指標のレポート、cdk.out)が「古いかもしれない」かの、決め方(docs/成果物の鮮度の判定.md)。
// ここには、ファイルの読み書きも、外部コマンドもない(constitution I)。時刻は、呼び出す側が渡す。推測であり、迷うときは知らせない。
import type { ChangeStatus } from "./change-tree";
import type { Language, ReportMetricId } from "./metrics";

/** 時刻の出どころ。`modified`: 作業中のフォルダーのファイルの更新時刻。`committed`: コミットの時刻。 */
export type FreshnessBasis = "modified" | "committed";
/** `stale`: 変更のコードより前に作られたようだ。`not-covered`: 変えたファイルが、レポートに入っていない。 */
export type FreshnessState = "stale" | "not-covered";

/** 許す幅(ミリ秒)。同じ機械の更新時刻は 60 秒、別の機械の時計が混ざるコミットの時刻は 300 秒。 */
export const TOLERANCE_MS: Readonly<Record<FreshnessBasis, number>> = {
  modified: 60_000,
  committed: 300_000,
};

/** レポートの時刻が、いまよりこれ以上先なら、時計の誤りと見て、知らせない。 */
export const FUTURE_LIMIT_MS = 24 * 60 * 60 * 1000;

const GENERATED_DIRS: ReadonlySet<string> = new Set([
  "node_modules",
  "dist",
  "build",
  "__generated__",
  ".venv",
  "venv",
  "__pycache__",
]);
const GENERATED_NAME =
  /(\.d\.ts|\.min\.[a-z]+|\.generated\.[a-z]+|_pb2\.py|_pb2_grpc\.py|\.pb\.ts)$/;

const nameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
const dirsOf = (path: string): string[] => path.split("/").slice(0, -1);

/** 機械が作ったファイルか。フォルダー名は、区切りごとに、まるごと比べる(`distance/` は当たらない)。 */
export const isGeneratedPath = (path: string): boolean =>
  dirsOf(path).some((d) => GENERATED_DIRS.has(d)) || GENERATED_NAME.test(nameOf(path));

const TEST_DIRS: ReadonlySet<string> = new Set(["test", "tests", "__tests__"]);
const TEST_NAME = /^(test_.*\.py|.*_test\.py|conftest\.py|.*\.(test|spec)\.tsx?)$/;

/** テストのファイルか。 */
export const isTestPath = (path: string): boolean =>
  dirsOf(path).some((d) => TEST_DIRS.has(d)) || TEST_NAME.test(nameOf(path));

interface ChangedFile {
  readonly path: string;
  readonly status: ChangeStatus;
}

/**
 * レポートと比べる、変えたコード。削除、ほかの言語、生成されたファイルを外す。
 * カバレッジは、テストを数える(テストを変えると変わる)。ほかの指標は、テストを数えない(レポートに含めないことが多い)。
 */
export function changedCode(
  files: readonly (ChangedFile & { readonly language: Language })[],
  language: Language,
  metric: ReportMetricId,
): string[] {
  return files
    .filter(
      (f) =>
        f.status !== "deleted" &&
        f.language === language &&
        !isGeneratedPath(f.path) &&
        (metric === "coverage" || !isTestPath(f.path)),
    )
    .map((f) => f.path);
}

const CDK_EXTENSIONS = /\.(ts|tsx|js|mjs|cjs|py|java|cs|go)$/;

/**
 * `cdk.out` と比べる、変えたコード。アプリのフォルダー(直下は空文字)の中の、コードと `cdk.json`。
 * 出力先、削除、テスト、生成されたファイルは外す。パスの順。
 */
export function cdkSourcePaths(
  changes: readonly ChangedFile[],
  appDir: string,
  outDir: string,
): string[] {
  return changes
    .filter(
      (c) =>
        c.status !== "deleted" &&
        (appDir === "" || c.path.startsWith(`${appDir}/`)) &&
        !c.path.startsWith(`${outDir}/`) &&
        (CDK_EXTENSIONS.test(c.path) || nameOf(c.path) === "cdk.json") &&
        !isGeneratedPath(c.path) &&
        !isTestPath(c.path),
    )
    .map((c) => c.path)
    .sort();
}

export interface JudgeInput {
  readonly basis: FreshnessBasis;
  readonly now: number;
  /** レポートの時刻(ミリ秒)。取れないとき null。 */
  readonly reportAt: number | null;
  /** 変えたコードの、いちばん新しい時刻(ミリ秒)。取れないとき null。 */
  readonly sourceAt: number | null;
  /** 変えたコードのどれかが、レポートに入っているか。この形式で見分けられないとき null。 */
  readonly covered: boolean | null;
}

/** 古いかもしれないか。迷うときは null(知らせない)。 */
export function judgeFreshness(input: JudgeInput): FreshnessState | null {
  const { basis, now, reportAt, sourceAt, covered } = input;
  if (reportAt === null || reportAt > now + FUTURE_LIMIT_MS) return null;
  if (sourceAt !== null && sourceAt - reportAt > TOLERANCE_MS[basis]) return "stale";
  return covered === false ? "not-covered" : null;
}

export interface FreshnessEntry {
  readonly language: Language;
  readonly metric: ReportMetricId;
  readonly state: FreshnessState;
  /** 読んだレポートのパス(リポジトリの直下から)。 */
  readonly report: string;
  readonly basis: FreshnessBasis;
  /** ISO 8601(UTC)。 */
  readonly reportAt: string;
  readonly sourceAt: string | null;
  /** `sourceAt - reportAt`(秒)。負にならない。`sourceAt` がないとき null。 */
  readonly behindSeconds: number | null;
}

export interface EntryInput {
  readonly language: Language;
  readonly metric: ReportMetricId;
  readonly state: FreshnessState;
  readonly report: string;
  readonly basis: FreshnessBasis;
  readonly reportAt: number;
  readonly sourceAt: number | null;
}

export const behindSeconds = (reportAt: number, sourceAt: number | null): number | null =>
  sourceAt === null ? null : Math.max(0, Math.round((sourceAt - reportAt) / 1000));

export function toEntry(input: EntryInput): FreshnessEntry {
  const { reportAt, sourceAt } = input;
  return {
    language: input.language,
    metric: input.metric,
    state: input.state,
    report: input.report,
    basis: input.basis,
    reportAt: new Date(reportAt).toISOString(),
    sourceAt: sourceAt === null ? null : new Date(sourceAt).toISOString(),
    behindSeconds: behindSeconds(reportAt, sourceAt),
  };
}

/** `cdk.out` の、古いかもしれないアプリ(`GET /api/iac-diagram` の `notes.cdkOutStale`)。 */
export interface CdkOutStale {
  /** アプリのフォルダー(直下は `.`)。 */
  readonly dir: string;
  readonly out: string;
  readonly basis: FreshnessBasis;
  readonly outAt: string;
  readonly sourceAt: string;
  readonly behindSeconds: number;
}
