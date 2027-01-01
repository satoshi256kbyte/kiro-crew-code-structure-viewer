// 言語ごとの、レポートの探すパスと、読み取り。指標をファイルごとに足すときは、SOURCES に 1 行足す。
// 探すパスは、リポジトリの直下からの、決まったものだけ(constitution II)。案内するツールのレポートの作り方(src/web/metric-text.ts)と、そろえる。
import {
  parseCobertura,
  parseEslint,
  parseLcov,
  parseLizard,
  parseRadon,
  type ReportParser,
} from "./metric-reports";
import type { FileMetricId } from "./metrics";

export const LANGUAGES = ["python", "typescript"] as const;
export type Language = (typeof LANGUAGES)[number];

/** レポートの大きさの上限(文字数)。超えたら、ないのと同じに扱う。 */
export const MAX_REPORT_CHARS = 10 * 1024 * 1024;

const EXTENSIONS: Readonly<Record<string, Language>> = {
  ".py": "python",
  ".ts": "typescript",
  ".tsx": "typescript",
  ".mts": "typescript",
  ".cts": "typescript",
};

/** パスの拡張子から、言語を決める。対応していなければ null。 */
export function languageOfPath(path: string): Language | null {
  const file = path.slice(path.lastIndexOf("/") + 1);
  const dot = file.lastIndexOf(".");
  return dot < 0 ? null : (EXTENSIONS[file.slice(dot).toLowerCase()] ?? null);
}

export interface ReportSource {
  readonly language: Language;
  readonly metric: FileMetricId;
  /** 探すパス(この順)。 */
  readonly paths: readonly string[];
  /** 読み取り(この順に試し、最初に読めたものを使う)。 */
  readonly parsers: readonly ReportParser[];
}

export const SOURCES: readonly ReportSource[] = [
  { language: "python", metric: "coverage", paths: ["coverage.xml"], parsers: [parseCobertura] },
  {
    language: "python",
    metric: "complexity",
    paths: ["radon.json", "reports/radon.json", "lizard.csv", "reports/lizard.csv"],
    parsers: [parseRadon, parseLizard],
  },
  {
    language: "typescript",
    metric: "coverage",
    paths: ["coverage/lcov.info", "lcov.info", "coverage/cobertura-coverage.xml"],
    parsers: [parseLcov, parseCobertura],
  },
  {
    language: "typescript",
    metric: "complexity",
    paths: [
      "eslint-report.json",
      "eslint.json",
      "reports/eslint.json",
      "lizard.csv",
      "reports/lizard.csv",
    ],
    parsers: [parseEslint, parseLizard],
  },
];
