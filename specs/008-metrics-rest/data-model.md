# Data Model: 指標の残り

[docs/API.md](../../docs/API.md) の `GET /api/metrics` の拡張と、内部の定義。

## MetricsResponse(拡張)

- `files[].metrics`: `coverage`、`complexity` に、`duplication`、`lint`、`todo` が足される。すべて `{ head, base }`(数字か
  `null`)。
- `unavailable[].metric`: `coverage`、`complexity`、`duplication`、`lint`。

## 内部

| 名前 | 場所 | 意味 |
| --- | --- | --- |
| `REPORT_METRICS` | `src/core/metrics.ts` | レポートを読む指標(`coverage`、`complexity`、`duplication`、`lint`)。案内と「使わない」の対象 |
| `FILE_METRICS` | 同上 | ファイルごとの指標(上に `todo`)。バッジと表の対象 |
| `METRICS` | 同上 | 目安(`duplication`: 2.9 / 4.9、`lint`: 0 / 9、`todo`: 目安なし) |
| `shouldShowBadge` | 同上 | バッジを出す条件 |
| `SOURCES` | `src/core/metric-catalog.ts` | 言語と指標ごとの、探すパスと読み取り。`absentIsZero` を足す |
| `parseJscpd`、`parseRuffLint`、`parseEslintLint` | `src/core/metric-reports.ts` | レポートの読み取り |
| `countTodos` | `src/core/todos.ts` | TODO の数え方 |
