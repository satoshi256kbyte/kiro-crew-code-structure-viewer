// 指標の説明の文と、案内するツール。docs/機能-指標.md の「目安と説明」、docs/API.md の「案内するツール」のとおり。
// 目安の数字は src/core/metrics.ts にある。説明の文の数字は、そろえる。
import type { Language, MetricId, ReportMetricId } from "../core/metrics";

export const METRIC_LABEL: Readonly<Record<MetricId, string>> = {
  coverage: "カバレッジ",
  complexity: "複雑度",
  coupling: "結合度",
  duplication: "重複コード",
  lint: "リント",
  todo: "TODO",
};

export const LANGUAGE_LABEL: Readonly<Record<Language, string>> = {
  python: "Python",
  typescript: "TypeScript",
};

export const METRIC_EXPLAIN: Readonly<Record<MetricId, string>> = {
  coverage:
    "テストが実行した行の割合です。高いほど、テストで確かめられている部分が多いことを表します。目安は、80% 以上が良い、60% 以上 80% 未満が注意、60% 未満が悪い、です。目安は一般的な値で、プロジェクトによって適した値は違います。",
  complexity:
    "処理の分かれ道(if や繰り返しなど)の多さです。ファイルの中で、いちばん高い関数の値を出します。低いほど、読みやすく、テストしやすくなります。目安は、1〜10 が良い、11〜20 が注意、21 以上が悪い、です。目安は一般的な値で、プロジェクトによって適した値は違います。",
  coupling:
    "そのクラスが使っている(継承を含む)、ほかのクラスの数です。少ないほど、ほかのクラスの変更の影響を受けにくくなります。クラス図にあるクラスだけを数えます。目安は、5 以下が良い、6〜9 が注意、10 以上が悪い、です。目安は一般的な値で、プロジェクトによって適した値は違います。",
  duplication:
    "ほかの場所と同じ内容のコードが、ファイルの中で占める割合です。低いほど、同じ直しを何か所にも入れる手間と、直し忘れが減ります。目安は、3% 未満が良い、3% 以上 5% 未満が注意、5% 以上が悪い、です。5% 以上のときと、基準から変わったときだけ、バッジを出します。目安は一般的な値で、プロジェクトによって適した値は違います。",
  lint: "コードの書き方の決まりを、ツールが自動で調べて、指摘した数です。少ないほど、決まりから外れた書き方が少ないことを表します。目安は、0 件が良い、1〜9 件が注意、10 件以上が悪い、です。1 件以上のときと、基準から変わったときだけ、バッジを出します。目安は一般的な値で、プロジェクトによって適した値は違います。",
  todo: "コードに書かれた、やり残しの印(TODO、FIXME、HACK、XXX)の数です。大文字と小文字は区別せず、別の語の一部にも当たります。数が増えると、やり残しが増えたことを表します。目安の値はなく、増えたら赤、減ったら緑で出ます。基準から数が変わったときだけ、バッジを出します。",
};

/** 結合度に差があるとき、説明の最後に足す文(docs/機能-結合度の変化.md の「決まり」)。 */
export const COUPLING_CHANGE_EXPLAIN =
  "▲ は、基準ブランチから分かれたときより増えたこと、▼ は減ったこと、±0 は同じことを表します。結合度は少ないほど良いので、増えると赤、減ると緑で出ます。";

export interface Tool {
  readonly name: string;
  /** 入れ方のコマンド。 */
  readonly install: string;
  /** レポートを作るやり方(コマンド)。書き出す先は、src/core/metric-catalog.ts の探すパス。 */
  readonly report: string;
}

/** 候補のツール。おすすめの順(先頭が「おすすめ」)。ツールは、この画面が自動で入れない(constitution III)。 */
export const TOOLS: Readonly<Record<Language, Readonly<Record<ReportMetricId, readonly Tool[]>>>> =
  {
    python: {
      coverage: [
        {
          name: "pytest-cov",
          install: "pip install pytest-cov",
          report: "pytest --cov --cov-report=xml",
        },
        {
          name: "coverage.py",
          install: "pip install coverage",
          report: "coverage run -m pytest && coverage xml",
        },
      ],
      complexity: [
        { name: "radon", install: "pip install radon", report: "radon cc -j . > radon.json" },
        { name: "lizard", install: "pip install lizard", report: "lizard --csv . > lizard.csv" },
      ],
      duplication: [
        {
          name: "jscpd",
          install: "npm install --save-dev jscpd",
          report: "npx jscpd . --reporters json --output reports",
        },
      ],
      lint: [
        {
          name: "ruff",
          install: "pip install ruff",
          report: "ruff check --output-format json . > ruff.json",
        },
      ],
    },
    typescript: {
      coverage: [
        {
          name: "Vitest(v8)",
          install: "npm install --save-dev @vitest/coverage-v8",
          report: "npx vitest run --coverage --coverage.reporter=lcov",
        },
        {
          name: "c8",
          install: "npm install --save-dev c8",
          report: "npx c8 --reporter=lcov <テストのコマンド>",
        },
        {
          name: "Jest",
          install: "npm install --save-dev jest",
          report: "npx jest --coverage --coverageReporters=lcov",
        },
      ],
      complexity: [
        {
          name: "ESLint(complexity の規則)",
          install: "npm install --save-dev eslint",
          report: `npx eslint --rule '{"complexity":["warn",0]}' -f json -o eslint-report.json .`,
        },
        { name: "lizard", install: "pip install lizard", report: "lizard --csv . > lizard.csv" },
      ],
      duplication: [
        {
          name: "jscpd",
          install: "npm install --save-dev jscpd",
          report: "npx jscpd . --reporters json --output reports",
        },
      ],
      lint: [
        {
          name: "ESLint",
          install: "npm install --save-dev eslint",
          report: "npx eslint -f json -o eslint-lint.json .",
        },
      ],
    },
  };
