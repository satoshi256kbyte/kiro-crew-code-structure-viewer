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

## 決めたこと

クエリの名前を `ref` にしたのは、`check:read-only` が、`branch` という文字列を、git の書き込みのサブコマンドとして止めるため
(constitution I の検査を、ゆるめない)。URL のクエリに `branch` は使わない。

環境変数は [設定.md](設定.md) に書く。

`path` は、変更ツリーにあるものだけを受ける。リポジトリの外のパスは、形を見て断り、変更ツリーとの照合でも断る(constitution II)。
git には、パスを、`--literal-pathspecs` と `--` のあとで渡す(`*` などを、パターンとして読ませない)。
