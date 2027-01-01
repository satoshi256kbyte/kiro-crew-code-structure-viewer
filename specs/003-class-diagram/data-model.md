# Data Model: クラス図

## ClassDiagramResponse

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `branch` | string / null | 見ているブランチ |
| `base` | string / null | 基準ブランチ |
| `classes` | ClassNode[] | 図の箱 |
| `relations` | Relation[] | 図の線 |
| `notes` | Notes | 対象外と、省いた旨 |

## ClassNode

`id`(`<パス>#<名前>`)、`name`、`kind`(`class` / `interface`)、`path`、`language`(`python` / `typescript`)、
`status`(`added` / `modified` / `deleted` / `unchanged`)、`methods`(20 まで)、`moreMethods`。

## Relation

`kind`(`inherits` / `uses`)、`from`、`to`(どちらも、`classes` の `id`)。

## Notes

`unsupportedFiles`、`unreadableFiles`、`truncated`。

## 決まり

- 状態: 追加のファイルのクラスは `added`。削除のファイルのクラスは `deleted`。更新のファイルは、前後の同じ名前のクラスを突き合わせ、
  後だけにあれば `added`、前だけにあれば `deleted`、文字の SHA-256 が違えば `modified`、同じなら `unchanged`。
- 変更のないファイルのクラスは `unchanged`。そのクラスから出る関係は、出さない(1 段)。
- 参照の名前が、複数のクラスに当たるとき: 同じファイルのクラス、次に、名前が 1 つに決まるクラス。決まらなければ、つながない。
- 関係は、(`from`、`to`)の組ごとに 1 つ。`inherits` があれば `uses` は出さない。自分自身への関係は出さない。
- `classes` は 200 まで。超えたら、先頭から 200 を残し、`truncated` を `true` にする。`relations` は、残ったクラスの間だけ。
