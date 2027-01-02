# Data Model: IaC の構成図

保存するデータは、ない(constitution VI)。型は `src/core/iac-model.ts`、`src/core/iac-diagram.ts`、`src/core/iac-rules.ts`。

## 読み手が返す形(`HclDocument`)

| 型 | 意味 |
| --- | --- |
| `HclBlock` | `type`(`resource`、`module` など)、`labels`、`body`(`attrs`、`blocks`) |
| `HclValue` | 文字、数、真偽、null、一覧、対応、`HclRef`(参照)、`HclUnresolved`(未解決)、`HclTemplate`(文字の中の式)、`HclCall`(関数) |

## 共通の形(`IacResource`)

| フィールド | 意味 |
| --- | --- |
| `id` | `<フォルダー>/<種類>.<名前>` |
| `type`、`name`、`kind` | 種類、名前、`resource` か `module` |
| `dir`、`path` | フォルダー、書かれたファイル |
| `source`、`count` | モジュールの `source`、数の `count` |
| `notes` | `count`、`for-each`、`dynamic`、`unresolved` |
| `config` | 設定。入れ子のブロックは、名前で、対応の一覧 |
| `refs` | 指している先の `id`(同じフォルダー) |

## 決めごと(`Grant`)

`category`(`permission`、`network`)、`key`、`level`(1〜3)、`label`。同じリソースの、前後の合計の大きさを比べる(docs/IaCの判定.md)。

## 応答

`docs/API.md` の `GET /api/iac-diagram`。`DiagramResource`、`DiagramEdge`、`ResourceMark`。
