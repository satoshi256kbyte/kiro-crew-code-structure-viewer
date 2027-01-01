# Data Model: 差分の表示

## FileDiffResponse

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `path` | string | 開いたファイルのパス |
| `status` | `added` / `modified` / `deleted` | 変更ツリーと同じ |
| `reason` | `binary` / `sensitive` / null | 出せない理由。あるとき `hunks` は空 |
| `view` | `diff` / `file` | 出し方 |
| `hunks` | Hunk[] | まとまり |
| `truncated` | boolean | 5,000 行で切ったか |

## Hunk と DiffLine

- Hunk: `lines: DiffLine[]`。
- DiffLine: `kind`(`context` / `added` / `removed`)、`oldNo`(added は null)、`newNo`(removed は null)、`text`。

## 決まり

- `view: file` は、まとまり 1 つ。`view: diff` は、変更のある行から前後 3 行までをまとめ、行番号がつながらない所で分ける。
- 行番号は、昇順。追加の行の `newNo`、削除の行の `oldNo` は、それぞれ、1 ずつ増える。
- 5,000 行を超えたら、行の数で切り(まとまりをまたぐときは、そこで打ち切る)、`truncated` を `true` にする。
