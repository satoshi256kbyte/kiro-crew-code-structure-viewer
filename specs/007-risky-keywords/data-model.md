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

## 決まり

- 色(`toneOf`): `head > base` は `red`、`head < base` は `green`、同じは `gray`。
- 増減の文字(`formatChange`): `▲n`、`▼n`、`±0`。n は、差の大きさ。
- 上位の選び方(`pickTop`): 危険度の順を保ち、上限まで。残りの数(`omitted`)は、省いた名前の数。
- 含める条件: `head` と `base` の、どちらかが 1 以上。
