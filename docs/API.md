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
      "moreMethods": 0,
      "coupling": 2,
      "baseCoupling": 1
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
- `coupling` は、結合度。そのクラスから出る `relations`(継承と利用の両方)の、重ならない `to` の数。`relations` は、同じ組を 1 つにして返すので、
  継承と利用の両方がある相手は、1 つと数える。自分自身は数えない。200 を超えて省いたクラスへの関係も数える。
  変更のないファイルから足したクラス(関係をたどらない)は、数えきれないので `null`。
  `deleted` のクラスの `coupling` は、基準ブランチから分かれたところの中身で数えた値。
- `baseCoupling` は、基準ブランチから分かれたところでの、同じクラスの結合度。`coupling` と同じ数え方を、基準の中身に当てはめる。
  同じクラスは、`id`(パスと名前)が同じもので決める。`added` のクラス(基準にない)、`deleted` のクラス(`coupling` が基準の値)、
  変更のないファイルから足したクラスは `null`。`modified` と `unchanged` のクラスで、基準にもあるものだけ、数が入る。
  画面は、`coupling` と `baseCoupling` の差を出す。`relations` には、基準の関係は入らない。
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

### 基準の結合度

`baseCoupling` を数える関係は、基準ブランチから分かれたところの、次のクラスの間で作る。選んだブランチの `relations` と同じ決め方(同じ名前のクラスが複数あるときの結びつけ方を含む)で、
重ならない相手を数える。

- 変更したファイル(追加と削除を含む。追加したファイルは、基準にないので空)の、基準の中身のクラス。
- それらが継承、利用している、変更のないファイルのクラス(1 段だけ。基準の中身から探す)。探す数の上限は、選んだブランチの側と同じ。
- 基準の中身は、読むだけ(`git cat-file`、`git grep` の、基準から分かれたコミットへの読み取り)。クラスを 200 までに省く決まりは、数には当てはめない(`coupling` と同じ)。
- 基準の中身が読めないファイル(1 MB を超える、形が読み取れない)のクラスは、`baseCoupling` が `null`。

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

## `GET /api/metrics`

選んだブランチの、変更したファイルの、カバレッジと複雑度を返す。既存のレポートを読むだけで、テストもツールも動かさない(constitution I、III)。
結合度は、ここではなく、`/api/class-diagram` の `coupling` で返す。

| クエリ | 意味 |
| --- | --- |
| `ref`(任意) | 見るブランチ。`/api/change-tree` と同じ決め方 |

### 200(metrics)

```json
{
  "branch": "feature/metrics",
  "base": "main",
  "files": [
    {
      "path": "lib/calc.py",
      "language": "python",
      "metrics": {
        "coverage": { "head": 85.0, "base": 60.0 },
        "complexity": { "head": 12, "base": 3 }
      }
    }
  ],
  "unavailable": [{ "language": "typescript", "metric": "complexity" }],
  "notes": { "truncated": false }
}
```

- `files` は、変更したファイルのうち、対応する言語(Python は `.py`、TypeScript は `.ts`、`.tsx`、`.mts`、`.cts`)で、削除でないもの。
  並びは、変更ツリーと同じ(パスの順)。300 を超えるときは、先頭から 300 を返し、`notes.truncated` が `true`。秘密のファイルは含めない。
- `language` は `python`、`typescript`。`metrics` のキーは指標の名前(`coverage`、`complexity`)。指標を足すときは、キーが増える。
- `head` は、選んだブランチの数字、`base` は、基準から分かれたところの数字。数字が取れないときは `null`。
  `coverage` は、実行された行の割合(%)で、小数第 1 位まで。`complexity` は、ファイルの中の関数のうち、最大の値(整数)。
- `unavailable` は、変更したファイル(`files`)がある言語のうち、選んだブランチのレポートが 1 つも読めなかった、言語と指標の組。
  言語は `python`、`typescript` の順、指標は `coverage`、`complexity` の順。`unavailable` にある組の `head` は、すべて `null`
  (画面は「未取得」と出す)。`unavailable` になく `head` が `null` のときは、レポートにそのファイルがない(画面は「不明」と出す)。
- 基準ブランチがないとき、`files` と `unavailable` は空。ブランチがないとき、`branch` と `base` は `null`。

### エラー(metrics)

| 状態 | 本文 | 条件 |
| --- | --- | --- |
| 400 | `{"error":"unknown-branch"}` | `ref` が一覧にない |
| 503 | `{"error":"no-target"}` | `TARGET_REPO` がない |
| 500 | `{"error":"git-failed"}` | git が失敗した。中身は書かない |

### レポートの読み方

- レポートは、次の表の、決まったパス(リポジトリの直下から)だけを探す。表の順に読み、最初に読めたものを使う。全体の検索はしない。
- 選んだブランチが、編集中のブランチ(`HEAD` が指す)なら、作業中のフォルダーのファイルを先に読み、なければ、ブランチに入っているファイルを読む。
  編集中でないブランチは、ブランチに入っているファイルだけを読む。基準は、基準から分かれたところに入っているファイルだけを読む。
- 形式は、中身で見分ける。読めない(壊れている、形が違う)、10 MB を超えるものは、ないのと同じに扱う。
- 作業中のフォルダーのファイルは、リポジトリの中の普通のファイルだけを読む。シンボリックリンクで、リポジトリの外を指すものは、読まない(constitution II)。
- レポートの中のパスは、絶対パスや、ソースのフォルダーからの相対パスのことがある。変更したファイルのパスと、末尾の一致で結びつける
  (完全に一致するものを先に。それ以外は、`/` で区切った末尾が一致するもののうち、最も長いもの)。拡張子で、言語に分ける。

| 言語 | 指標 | 探すパス(この順) | 形式 |
| --- | --- | --- | --- |
| Python | カバレッジ | `coverage.xml` | Cobertura の XML |
| Python | 複雑度 | `radon.json`、`reports/radon.json`、`lizard.csv`、`reports/lizard.csv` | radon の JSON(`radon cc -j`)、lizard の CSV(`lizard --csv`) |
| TypeScript | カバレッジ | `coverage/lcov.info`、`lcov.info`、`coverage/cobertura-coverage.xml` | lcov、Cobertura の XML |
| TypeScript | 複雑度 | `eslint-report.json`、`eslint.json`、`reports/eslint.json`、`lizard.csv`、`reports/lizard.csv` | ESLint の JSON(`complexity` の規則のメッセージ)、lizard の CSV |

- Cobertura は、`class` の `filename` と、`line` の `hits` から、実行された行の割合を出す(`line` がないときは `line-rate`)。lcov は、`SF`、
  `LF`、`LH`。
- radon は、関数とメソッドの `complexity` の最大。クラス自体の値は使わない。ESLint は、`complexity` の規則のメッセージの `complexity of N` の最大。
- lizard は、1 行が 1 つの関数で、2 番目の列(CCN)と、7 番目の列(ファイル)を使う。

### 案内するツール

取れない指標の案内は、画面が出す(サーバーは、`unavailable` だけを返す)。候補は、言語と指標ごとに、おすすめの順に並べ、1 つに「おすすめ」を付ける。
ツールを、この製品が自動で入れることはない(constitution III)。

| 言語 | 指標 | 候補(おすすめが先) | レポートの作り方 |
| --- | --- | --- | --- |
| Python | カバレッジ | pytest-cov(おすすめ)、coverage.py | `pytest --cov --cov-report=xml`、`coverage run -m pytest && coverage xml` |
| TypeScript | カバレッジ | Vitest の v8(おすすめ)、c8、Jest | `npx vitest run --coverage --coverage.reporter=lcov`、`npx c8 --reporter=lcov <テストのコマンド>`、`npx jest --coverage --coverageReporters=lcov` |
| Python | 複雑度 | radon(おすすめ)、lizard | `radon cc -j . > radon.json`、`lizard --csv . > lizard.csv` |
| TypeScript | 複雑度 | ESLint の `complexity`(おすすめ)、lizard | `npx eslint --rule '{"complexity":["warn",0]}' -f json -o eslint-report.json .`、`lizard --csv . > lizard.csv` |

## 決めたこと

クエリの名前を `ref` にしたのは、`check:read-only` が、`branch` という文字列を、git の書き込みのサブコマンドとして止めるため
(constitution I の検査を、ゆるめない)。URL のクエリに `branch` は使わない。

環境変数は [設定.md](設定.md) に書く。

`path` は、変更ツリーにあるものだけを受ける。リポジトリの外のパスは、形を見て断り、変更ツリーとの照合でも断る(constitution II)。
git には、パスを、`--literal-pathspecs` と `--` のあとで渡す(`*` などを、パターンとして読ませない)。

クラス図は、対象のファイルを、文字として読んで、形だけを調べる。対象のコードは動かさない(constitution I)。
読むファイルは、git が返した、リポジトリの中のパスだけ(constitution II)。変更のないファイルを読む数は、30 まで。

指標のレポートは、対象のリポジトリの、作業中のフォルダーと、ブランチの中身から、読むだけにする。サーバーは、対象にも、自分のフォルダーにも、何も書かない
(constitution I、VI)。「使わない」指標の選びは、サーバーに覚えず、画面が、ブラウザに覚える([設定.md](設定.md))。
結合度は、クラス図の関係から数えるので、外部のツールもレポートも要らない。複雑度の数え方は、ツールによって小さな違いがあるので、
基準と選んだブランチは、同じツールのレポートで比べる(同じパスの順で読むので、同じリポジトリでは同じ形式になる)。
