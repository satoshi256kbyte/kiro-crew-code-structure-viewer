// 言語ごとの、レポートの探すパスと、読み取り。指標をファイルごとに足すときは、SOURCES に 1 行足す。
// 探すパスは、リポジトリの直下からの、決まったものだけ(constitution II)。案内するツールのレポートの作り方(src/web/metric-text.ts)と、そろえる。
import {
  parseCobertura,
  parseEslint,
  parseEslintLint,
  parseJscpd,
  parseLcov,
  parseLizard,
  parseRadon,
  parseRuffLint,
  type ReportParser,
} from "./metric-reports";
import type { Language, ReportMetricId } from "./metrics";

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
  readonly metric: ReportMetricId;
  /** 探すパス(この順)。 */
  readonly paths: readonly string[];
  /** 読み取り(この順に試し、最初に読めたものを使う)。 */
  readonly parsers: readonly ReportParser[];
  /**
   * 読めたレポートに、そのファイルの行がないとき、0 として読む(指摘のあるファイルだけを書く形式。ruff)。
   * false(既定)のときは、数字がない(不明)。
   */
  readonly absentIsZero?: boolean;
  /**
   * このレポートが、調べたファイルをすべて書く形式のとき true。変えたファイルが 1 つも入っていなければ、古いかもしれない
   * (docs/成果物の鮮度の判定.md)。指摘のある(しきい値を超えた)ものだけを書く形式、関数ごとの形式は、false(既定)。
   */
  readonly listsAllFiles?: boolean;
}

const JSCPD_PATHS = ["jscpd-report.json", "reports/jscpd-report.json", "report/jscpd-report.json"];

export const SOURCES: readonly ReportSource[] = [
  {
    language: "python",
    metric: "coverage",
    paths: ["coverage.xml"],
    parsers: [parseCobertura],
    listsAllFiles: true,
  },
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
    listsAllFiles: true,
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
  {
    language: "python",
    metric: "duplication",
    paths: JSCPD_PATHS,
    parsers: [parseJscpd],
    listsAllFiles: true,
  },
  {
    language: "typescript",
    metric: "duplication",
    paths: JSCPD_PATHS,
    parsers: [parseJscpd],
    listsAllFiles: true,
  },
  {
    language: "python",
    metric: "lint",
    paths: ["ruff.json", "reports/ruff.json"],
    parsers: [parseRuffLint],
    absentIsZero: true,
  },
  {
    language: "typescript",
    metric: "lint",
    paths: ["eslint-lint.json", "reports/eslint-lint.json", "eslint.json", "reports/eslint.json"],
    parsers: [parseEslintLint],
    listsAllFiles: true,
  },
];
