# Data Model: 結合度の変化

クラス図の [data-model](../003-class-diagram/data-model.md) と、指標の [data-model](../005-metrics-core/data-model.md) からの差。

## ClassNode の `baseCoupling`

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `coupling` | number / null | 選んだブランチの結合度(削除したクラスは、基準の数)。変更のないファイルから足したクラスは null |
| `baseCoupling` | number / null | 基準から分かれたところの、同じ `id` のクラスの結合度。追加、削除、変更のないファイルから足したクラス、基準の中身が読めないときは null |

## ファイルの表の結合度(画面)

| 項目 | 意味 |
| --- | --- |
| `head` | そのファイルのクラスの `coupling` の最大(`null` は除く) |
| `base` | そのファイルのクラスの `baseCoupling` の最大(`null` は除く)。1 つもなければ `null` |

## 決まり

- 差(画面): `diffOf("coupling", coupling, baseCoupling)`。どちらかが null なら、差なし。
- 色(画面): `judge("coupling", coupling, baseCoupling)`(005 の決めのまま)。
- 基準の数え込み: 基準の集まりの `Entry`(状態は変更なし、外部は、探して足した分)を、`linkEntries` に渡した、`partners` の大きさ。
