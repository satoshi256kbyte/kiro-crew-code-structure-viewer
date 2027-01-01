# API

このサーバーが出す API の契約。機能ごとの詳しいシナリオは `機能-*.md` に書く。

## `GET /api/change-tree`

| クエリ | 意味 |
| --- | --- |
| `ref`(任意) | 見るブランチ。手元のブランチの一覧にある名前だけ。ないと、編集中のブランチ、基準ブランチ、一覧の先頭の順 |

### 200

```json
{
  "repo": "sample",
  "branches": ["feature/tree", "main"],
  "branch": "feature/tree",
  "base": "main",
  "changes": {
    "totals": { "files": 2, "additions": 3, "deletions": 1 },
    "nodes": [
      {
        "kind": "dir",
        "name": "src",
        "path": "src",
        "lines": { "additions": 3, "deletions": 1 },
        "children": [
          {
            "kind": "file",
            "name": "a.ts",
            "path": "src/a.ts",
            "status": "modified",
            "lines": { "additions": 3, "deletions": 1 },
            "reason": null
          }
        ]
      }
    ]
  }
}
```

- `base` が `null`(基準ブランチなし)のとき、`changes` も `null`。
- `branches` が空(コミットがない)のとき、`branch`、`base`、`changes` は `null`。
- 差がないとき、`changes` は `totals` が 0、`nodes` が空。

### エラー

| 状態 | 本文 | 条件 |
| --- | --- | --- |
| 400 | `{"error":"unknown-branch"}` | `ref` が一覧にない |
| 503 | `{"error":"no-target"}` | `TARGET_REPO` がない |
| 500 | `{"error":"git-failed"}` | git が失敗した。中身は書かない |

## `GET /api/file-diff`

変更ツリーのファイル 1 つの、差分か、ファイル全体を返す。

| クエリ | 意味 |
| --- | --- |
| `path`(必須) | 開くファイルのパス。リポジトリの直下からの相対パス。`/api/change-tree` の `changes` にあるものだけ |
| `ref`(任意) | 見るブランチ。`/api/change-tree` と同じ決め方 |
| `view`(任意) | `diff`(既定)か `file`。`diff` は、変更のある行と前後 3 行。`file` は、すべての行 |

### 200(file-diff)

```json
{
  "path": "src/a.ts",
  "status": "modified",
  "reason": null,
  "view": "diff",
  "hunks": [
    {
      "lines": [
        { "kind": "context", "oldNo": 1, "newNo": 1, "text": "a" },
        { "kind": "removed", "oldNo": 2, "newNo": null, "text": "b" },
        { "kind": "added", "oldNo": null, "newNo": 2, "text": "B" }
      ]
    }
  ],
  "truncated": false
}
```

- `status` は `added`、`modified`、`deleted`。`kind` は `context`、`added`、`removed`。
- `hunks` は、続く行の組。`view` が `diff` のときは、変更と前後ごとに分かれる(間は、変更のない行が省かれている)。`file` のときは、1 つ。
- `reason` は、文字でないファイルが `binary`、鍵や認証情報のファイルが `sensitive`。どちらも `hunks` は空で、中身を読まない。それ以外は `null`。
- `truncated` は、行が 5,000 を超えて、省いたとき `true`(5,000 行まで返す)。
- 行の変更がない(実行権限だけが変わったなど)とき、`hunks` は空で、`reason` は `null`。
- 削除したファイルの `file` は、削除する前の中身(すべて `removed`)。

### エラー(file-diff)

| 状態 | 本文 | 条件 |
| --- | --- | --- |
| 400 | `{"error":"invalid-path"}` | `path` がない、空、絶対パス、`..` か空の区切りを含む、NUL を含む |
| 400 | `{"error":"invalid-view"}` | `view` が `diff`、`file` 以外 |
| 400 | `{"error":"unknown-branch"}` | `ref` が一覧にない |
| 404 | `{"error":"not-changed"}` | `path` が変更ツリーにない(基準ブランチがないときも) |
| 503 | `{"error":"no-target"}` | `TARGET_REPO` がない |
| 500 | `{"error":"git-failed"}` | git が失敗した。中身は書かない |

## `GET /api/class-diagram`

選んだブランチの、変更したファイルにあるクラスと、クラスどうしの関係を返す。変更したファイルのクラスが、継承、利用している、
変更のないファイルのクラスも、1 段だけ含める。

| クエリ | 意味 |
| --- | --- |
| `ref`(任意) | 見るブランチ。`/api/change-tree` と同じ決め方 |

### 200(class-diagram)

```json
{
  "branch": "feature/classes",
  "base": "main",
  "classes": [
    {
      "id": "lib/animals.py#Dog",
      "name": "Dog",
      "kind": "class",
      "path": "lib/animals.py",
      "language": "python",
      "status": "modified",
      "methods": [
        { "name": "fetch", "status": "added" },
        { "name": "bark", "status": "modified" },
        { "name": "sit", "status": "deleted" },
        { "name": "name", "status": "unchanged" }
      ],
      "moreMethods": 0
    }
  ],
  "relations": [{ "kind": "inherits", "from": "lib/animals.py#Puppy", "to": "lib/animals.py#Dog" }],
  "notes": { "unsupportedFiles": 1, "unreadableFiles": 0, "truncated": false }
}
```

- `id` は、`<パス>#<名前>`。同じファイルに同じ名前が複数あるときは、2 つ目から `#2`、`#3` を付ける。
- `kind` は `class`、`interface`。`language` は `python`、`typescript`。
- `status` は `added`、`modified`、`deleted`、`unchanged`。`deleted` は、基準ブランチから分かれたところの中身から読む。
  変更のないファイルのクラスは `unchanged`。
- `methods` は、メソッド(20 まで)。超えた数が `moreMethods`。1 つは `name`(書かれたとおりの名前)と `status` を持つ。
  `status` は `added`、`modified`、`deleted`、`unchanged`(クラスの `status` と同じ名前)。詳しい決め方は、下の「メソッドの状態」。
- `relations` の `kind` は `inherits`(継承。TypeScript の実装を含む)、`uses`(利用)。`from` が、子、または使う側。
  同じ組は、`inherits` だけを返す。自分自身への関係は返さない。
- `notes.unsupportedFiles` は、対応していない言語の、変更したファイルの数。文字でないファイルと、鍵や認証情報のファイルは、
  読まず、数えない。`notes.unreadableFiles` は、読めなかったファイルの数(1 MB を超える、形が読み取れない)。
- `notes.truncated` は、クラスが 200 を超えて、省いたとき `true`。
- 基準ブランチがないとき、`classes` と `relations` は空、`notes` は 0 と `false`。ブランチがないとき、`branch` と `base` は `null`。
- 対応する拡張子は、Python が `.py`。TypeScript が `.ts`、`.tsx`、`.mts`、`.cts`。

### エラー(class-diagram)

| 状態 | 本文 | 条件 |
| --- | --- | --- |
| 400 | `{"error":"unknown-branch"}` | `ref` が一覧にない |
| 503 | `{"error":"no-target"}` | `TARGET_REPO` がない |
| 500 | `{"error":"git-failed"}` | git が失敗した。中身は書かない |

### メソッドの状態

- `status` が `modified` のクラスだけ、メソッドに印が付く。`added`、`deleted`、`unchanged` のクラスの `methods` は、すべて `unchanged`
  (クラスの状態が、箱の枠で示される)。
- `modified` のクラスでは、基準ブランチから分かれたところのメソッドと、選んだブランチのメソッドを、名前で突き合わせる。
  同じ名前が複数あるとき(オーバーロードなど)は、書かれた順の、同じ番目どうしを突き合わせる。
  - 選んだブランチにだけある: `added`。基準ブランチにだけある: `deleted`(名前を変えたメソッドは、元が `deleted`、新しい方が `added`)。
  - 両方にあり、メソッドの文字(空白とコメントを含む)が違う: `modified`。同じ: `unchanged`。
- `deleted` のメソッドも、`methods` に含める。並びは、`added` と `modified`(選んだブランチの書かれた順)、`deleted`(基準ブランチの書かれた順)、
  `unchanged`(選んだブランチの書かれた順)。20 を超えるときは、この並びの先頭から 20 を残し、残りの数を `moreMethods` にする。
  変更したメソッドが先に残る。
- 変更の前は、`methods` が名前の文字列の配列だった。この形(`methods` の要素がオブジェクト)への変更は、画面と API を同じ PR で直す。

## 決めたこと

クエリの名前を `ref` にしたのは、`check:read-only` が、`branch` という文字列を、git の書き込みのサブコマンドとして止めるため
(constitution I の検査を、ゆるめない)。URL のクエリに `branch` は使わない。

環境変数は [設定.md](設定.md) に書く。

`path` は、変更ツリーにあるものだけを受ける。リポジトリの外のパスは、形を見て断り、変更ツリーとの照合でも断る(constitution II)。
git には、パスを、`--literal-pathspecs` と `--` のあとで渡す(`*` などを、パターンとして読ませない)。

クラス図は、対象のファイルを、文字として読んで、形だけを調べる。対象のコードは動かさない(constitution I)。
読むファイルは、git が返した、リポジトリの中のパスだけ(constitution II)。変更のないファイルを読む数は、30 まで。
