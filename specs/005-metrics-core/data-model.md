# Data Model: 指標

クラス図の [data-model](../003-class-diagram/data-model.md) からの差と、新しい API の形。

## MetricsResponse(`GET /api/metrics`)

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `branch` | string / null | 選んだブランチ |
| `base` | string / null | 基準ブランチ |
| `files` | FileMetrics[] | 変更したファイル(Python、TypeScript、削除を除く) |
| `unavailable` | { language, metric }[] | 選んだブランチのレポートが読めなかった、言語と指標の組 |
| `notes.truncated` | boolean | 300 を超えて省いたとき `true` |

## FileMetrics

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `path` | string | ファイルのパス |
| `language` | `python` / `typescript` | 言語 |
| `metrics` | Record<MetricId, MetricValue> | 指標ごとの数字 |

## MetricValue

`head`(選んだブランチ)と `base`(基準)。number か null。

## ClassNode の `coupling`

number または null。変更のないファイルから足したクラスは null。

## MetricDefinition(内部)

| 項目 | 意味 |
| --- | --- |
| `id` | `coverage`、`complexity`、`coupling` |
| `higherIsBetter` | 高いほど良いか |
| `good`、`caution` | 目安の境。向きに沿って `good` の範囲なら良い、`caution` の範囲なら注意、それより外なら悪い |

## ReportSource(内部)

言語、指標、探すパス(順)、読み取りの関数の並び。読み取りは、文字から、`Map<パス, 数字>` を返す。形が違えば null。

## 決まり

- 色(`judge`): 基準があり、差があるとき、向きに沿って、悪化は `red`、改善は `green`。それ以外は、目安(良いは `green`、注意は `yellow`、悪いは `red`)。
  数字がないとき `gray`。
- `unavailable`: 変更したファイルがある言語と、`head` のレポートが読めなかった指標の組。
- 「使わない」の一覧: `<言語>:<指標>` の文字列の集まり。
