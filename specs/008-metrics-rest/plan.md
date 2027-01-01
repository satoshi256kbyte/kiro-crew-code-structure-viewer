# Implementation Plan: 指標の残り

**Branch**: `feat/008-metrics-rest` | **Date**: 2027-01-01 | **Spec**: [spec.md](spec.md)

**Input**: [spec.md](spec.md)、[docs/機能-指標の残り.md](../../docs/機能-指標の残り.md)、[指標の plan](../005-metrics-core/plan.md)

## Summary

指標(005)の仕組み(`metric-catalog.ts` の `SOURCES`、`metric-reports.ts` の読み取り、`metrics-service.ts`、画面の `MetricBadges`、
`MetricsPanel`)に、3 つの指標を足す。
新しい依存はない。新しい API もなく、`GET /api/metrics` の `metrics` のキーと `unavailable` の指標が増える(互換のある拡張)。

- `src/core/metrics.ts`: `REPORT_METRICS`(レポートを読む 4 つ)、`FILE_METRICS`(5 つ。`todo` を足す)、`METRICS` に 3 行、
  `shouldShowBadge`、`formatValue`、`formatDiff`(`duplication` も `%` と `pt`)
- `src/core/metric-reports.ts`: `parseJscpd`、`parseRuffLint`、`parseEslintLint`
- `src/core/metric-catalog.ts`: `SOURCES` に 5 行(重複コード 2 言語、リント 2 言語、`absentIsZero`)
- `src/core/todos.ts`: `countTodos`(文字どおり、大文字小文字を区別しない)
- `src/core/metrics-service.ts`: 指標を `REPORT_METRICS` で回す。TODO は、`GitPort` で、基準と先頭を読む(追加は基準 0、読めない・大きい・`NUL` は
  `null`)
- `src/web/`: `metric-text.ts`(名前、説明、ツール)、`MetricBadges.tsx`(出す条件)、`MetricsPanel.tsx`(列、案内)、`style.css`(変更なし見込み)

## Technical Context

**Language/Version**: TypeScript 6、Node.js 26 | **Primary Dependencies**: 変更なし | **Storage**: なし(「使わない」は既存の
`localStorage` の鍵)

**Testing**: Vitest、fast-check、Playwright。対象は `test/fixtures/metrics-rest.ts`(基準にレポートと、対象のファイル。
`feature/metrics-rest` ほか)

**Performance Goals**: 100 ファイルの変更で 3 秒以内。TODO は、8 並列で読む(`mapLimit`)

**Constraints**: 読み取り専用、ツールを動かさない、HTML を解釈させない

## 決め方の選択

| 案 | 判定 | 理由 |
| --- | --- | --- |
| `FILE_METRICS` に `todo` を足し、レポートの指標は `REPORT_METRICS` に分ける | **採用** | `unavailable`、案内、「使わない」は、レポートのある指標だけが対象。型で、TODO が案内に入らないようにする |
| `todo` を、別の API(`/api/todos`)にする | 退ける | 画面の読み込みが増え、表の列をそろえる手間が出る。依頼は、同じ仕組みに足すこと |
| TODO を、注意キーワードの一覧に足す | 退ける | キーワードの分類(危険度)と、指標(基準との差の色)で、見せ方が違う。利用者の編集(足す、外す)も、TODO には要らない |
| TODO を、正規表現 `/todo\|fixme\|hack\|xxx/gi` で数える | **採用** | 入れ子の繰り返しがない。注意キーワードと同じ、文字どおり |
| TODO を、作業中のフォルダーからも読む | 退ける | 変更ツリーにない変更を数えない(注意キーワードと同じ) |
| jscpd の値を、`duplicates` から計算し直す | 退ける | 統計の `percentage` を使えば足りる。決まりが 2 か所に割れない |
| ruff の行のないファイルを、不明にする | 退ける | 指摘を直したファイルが、不明に見え、改善が見えなくなる。ruff は、指摘のあるファイルだけを書く |
| `absentIsZero` を、`ReportSource` の項目にする | **採用** | 形式ごとの性質で、データで持てる。サービスの分岐を増やさない |
| リントの目安を、設定で変えられるようにする | 退ける | この機能の外(YAGNI)。説明に「目安」と書く |
| 表の列の位置を、カバレッジの隣にする | 退ける | 005、006 の E2E の列の番号が変わる。結合度の後ろに足す |
| バッジを、常に出す | 退ける | 低くて変わらないものが並び、見る必要のあるものが埋もれる。依頼は、条件つき |
| 削除したファイルの TODO を出さない(005 にそろえる) | 退ける | 人の決定で、数える。消した TODO が見えないと、注意キーワードと食い違う |
| 削除したファイルを、すべて `files` に含める | 退ける | 基準が 0 のファイルが、空の行になる。基準が 1 以上のものだけ |
| `status` を足さず、画面が変更ツリーから削除を知る | 退ける | 表と行で、2 つの読み込みの突き合わせが要る。API に `status` を 1 つ足すほうが簡単 |
| 案内の候補に、読めない形式のツール(PMD CPD など)を並べる | 退ける | 入れても、レポートが読めない。読める形式のものだけ |

## Constitution Check

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I 読み取り専用 | 合格 | 新しい外部コマンドも、書き込みもない。TODO は、既存の `GitPort` の読み取り。`check:read-only` の規則は、ゆるめない |
| II 中身と秘密 | 合格 | 読むパスは、決まったものだけ。鍵や認証情報のファイルは、TODO も数えない。当たった周りの文は、返さない。ファイル名は、Preact が文字として入れる |
| III 指標(レポートを読む) | 合格 | 重複コードとリントは、既存のレポートを読むだけ。ツールは、自動で入れない。TODO は、取れないものがない |
| IV テスト | 合格 | 読み取り、数え方、サービス、バッジの条件は、ユニットとプロパティ。画面は、シナリオごとの E2E(9 個) |
| V 品質ゲート | 合格 | `docs/品質.md` の全ゲートを通す。しきい値は変えない |
| VI シンプル | 合格 | 新しい依存も、サーバー側の保存もない |

## Design Feedback

| Target | Section | Change | Design PR | Status |
| --- | --- | --- | --- | --- |
| `docs/API.md` | `GET /api/metrics`、レポートの読み方、案内するツール、TODO の数え方 | 3 指標の契約、読む形式とパス、ツール、数え方 | [#17](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/pull/17) | Open |
| `docs/設定.md` | 指標のレポート、ブラウザに覚えるもの | 対象の指標に重複コード、リントを足す。「使わない」の例 | [#17](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/pull/17) | Open |
| `docs/API.md` | `GET /api/metrics`(`files`、`status`)、「削除したファイルの TODO」 | 削除したファイルの TODO(基準が 1 以上)を `files` に含め、`status` を足す | [#17](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/pull/17) | Open |
| `docs/技術スタック.md` | None | 変更なし | None | None |
| 製品の記述 | `docs/機能-指標の残り.md`(新規)、`docs/機能-指標.md`(1 文) | この機能の PR で出す。人の承認が要る | None(この PR) | 承認待ち |

## Project Structure

```text
specs/008-metrics-rest/  spec.md plan.md research.md data-model.md quickstart.md contracts/api.md checklists/
analysis.md tasks.md
src/core/    metrics.ts metric-catalog.ts metric-reports.ts metrics-service.ts todos.ts
src/web/     metric-text.ts MetricBadges.tsx MetricsPanel.tsx
test/        fixtures/metrics-rest.ts  unit/ property/  e2e-web/指標の残り/
```

**Structure Decision**: 005 の分け方に沿う(`core` は純粋、`web` は画面)。

## Complexity Tracking

違反なし。
