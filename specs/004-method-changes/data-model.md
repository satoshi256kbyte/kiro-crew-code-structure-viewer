# Data Model: メソッドの変更表示

クラス図の [data-model](../003-class-diagram/data-model.md) からの差だけを書く。

## ClassNode の `methods`

名前の文字列の配列から、`MethodNode` の配列になる。

## MethodNode

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `name` | string | メソッドの名前(書かれたとおり) |
| `status` | `added` / `modified` / `deleted` / `unchanged` | メソッドの状態 |

## 内部(ParsedMethod)

`name`、`digest`(メソッドの節の文字の SHA-256。答えには出さない)。

## 決まり

- クラスの `status` が `modified` のときだけ、メソッドの `status` を突き合わせで決める。それ以外は、すべて `unchanged`。
- 突き合わせの鍵は、(名前、同じ名前の中の番号)。後だけにあれば `added`、前だけにあれば `deleted`、両方にあって `digest` が違えば `modified`。
- 並び: `added` と `modified`(後の順)、`deleted`(前の順)、`unchanged`(後の順)。先頭から 20 を `methods` に、残りを `moreMethods` にする。
