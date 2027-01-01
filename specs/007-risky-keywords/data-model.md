# Data Model: 注意キーワード

新しい API の形([docs/API.md](../../docs/API.md) の `GET /api/keywords`)と、内部の定義。

## KeywordsResponse

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `branch` | string / null | 選んだブランチ |
| `base` | string / null | 基準ブランチ |
| `files` | FileKeywords[] | 変更したファイル(Python、TypeScript)のうち、当たりがあるもの。パスの順 |
| `summary` | KeywordCount[] | `files` の合計。危険度の順 |
| `notes.truncated` | boolean | 300 を超えて省いたとき `true` |
| `notes.unreadableFiles` | number | 1 MB を超える、または読めず、数えなかったファイルの数 |

## FileKeywords

`path`、`language`(`python` / `typescript`)、`keywords`(KeywordCount の配列。危険度の順)。

## KeywordCount

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `keyword` | string | キーワードの名前 |
| `category` | string | 分類の名前(`dynamic-exec` など 12 個) |
| `head` | number | 選んだブランチの数 |
| `base` | number | 基準から分かれたところの数 |

## KeywordDefinition(内部)

| 項目 | 意味 |
| --- | --- |
| `id` | キーワードの名前(一覧の中で、重ならない) |
| `category` | 分類 |
| `patterns` | 言語ごとの、当たる書き方(`g` フラグ付きの正規表現)。ない言語は、探さない |

一覧(`ENTRIES`)の並びが、危険度の順。分類の順(`CATEGORIES`)は、分類の並び。一覧の中の分類の並びは、`CATEGORIES` の順と同じでなければならない(ユニットテストで確かめる)。

## 分類の順(画面の状態。追加)

`CategoryId[]`。`CATEGORIES`(初期の順)の並べ替え。すべての既知の分類を、1 回ずつ含む。

| 操作 | 結果 |
| --- | --- |
| `readOrder(raw)` | 覚えた文字から、順を作る。壊れた値は初期の順。知らない分類と重なりは捨て、ない分類は、初期の順で最後に足す |
| `serializeOrder(order)` | 覚える文字。初期の順と同じときは `null`(鍵を消す) |
| `moveCategory(order, id, -1 or 1)` | 1 つ上(下)に動かす。端は、動かさない |
| `sortByOrder(items, order)` | 分類の位置、同じ分類の中は、キーワードの初期の順。知らない分類は最後 |
| `positionOf(order, id)` | 1 から始まる位置(説明の「危険度 N/12」) |

保存: `localStorage` の `rsv.keyword-order`([docs/設定.md](../../docs/設定.md))。API の形は、変わらない。

## KeywordSettings(編集。追加)

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `disabled` | string[] | 数えない、標準のキーワードの名前。重ならない。標準にある名前だけ |
| `custom` | CustomKeyword[] | 足したキーワード。50 件まで |

`CustomKeyword`: `keyword`(名前 1〜40 文字)、`category`(標準の分類の名前か、`x:<名前 1〜30 文字>`)、
`language`(`all` / `python` / `typescript`)、`text`(探す文字 1〜100 文字)。
形と決まりは [docs/API.md](../../docs/API.md) の `POST /api/keywords`。ブラウザには、`rsv.keyword-settings` に、同じ形で覚える。

`Catalog`(内部): 数える一覧。項目は、名前、分類、言語ごとの `RegExp` か文字列。`rank`(名前から、初期の位置)、`categories`(初期の分類の並び)を持つ。

## 決まり

- 色(`toneOf`): `head > base` は `red`、`head < base` は `green`、同じは `gray`。
- 増減の文字(`formatChange`): `▲n`、`▼n`、`±0`。n は、差の大きさ。
- 上位の選び方(`pickTop`): 危険度の順を保ち、上限まで。残りの数(`omitted`)は、省いた名前の数。
- 含める条件: `head` と `base` の、どちらかが 1 以上。
