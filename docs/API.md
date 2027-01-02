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

選んだブランチの、変更したファイルの、カバレッジ、複雑度、重複コード、リント、TODO を返す。
カバレッジ、複雑度、重複コード、リントは、既存のレポートを読むだけで、テストもツールも動かさない(constitution I、III)。TODO は、git から読んだ文字を数える。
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
      "status": "modified",
      "metrics": {
        "coverage": { "head": 85.0, "base": 60.0 },
        "complexity": { "head": 12, "base": 3 },
        "duplication": { "head": 6.2, "base": 4.8 },
        "lint": { "head": 3, "base": 5 },
        "todo": { "head": 2, "base": 0 }
      }
    }
  ],
  "unavailable": [{ "language": "typescript", "metric": "complexity" }],
  "freshness": [
    {
      "language": "python",
      "metric": "coverage",
      "state": "stale",
      "report": "coverage.xml",
      "basis": "modified",
      "reportAt": "2027-01-02T08:00:00.000Z",
      "sourceAt": "2027-01-02T10:00:00.000Z",
      "behindSeconds": 7200
    }
  ],
  "notes": { "truncated": false }
}
```

- `files` は、変更したファイルのうち、対応する言語(Python は `.py`、TypeScript は `.ts`、`.tsx`、`.mts`、`.cts`)で、削除でないもの。
  例外として、削除したファイルのうち、基準の `todo` が 1 以上のものも含める(下の「削除したファイルの TODO」)。
  並びは、変更ツリーと同じ(パスの順)。300 を超えるときは、先頭から 300 を返し、`notes.truncated` が `true`。秘密のファイルは含めない。
- `status` は `added`、`modified`、`deleted`(変更ツリーと同じ)。`language` は `python`、`typescript`。`metrics` のキーは指標の名前(`coverage`、
  `complexity`、`duplication`、`lint`、`todo`)。指標を足すときは、キーが増える。
- `head` は、選んだブランチの数字、`base` は、基準から分かれたところの数字。数字が取れないときは `null`。
  `coverage` は、実行された行の割合(%)で、小数第 1 位まで。`complexity` は、ファイルの中の関数のうち、最大の値(整数)。
  `duplication` は、ファイルのうち、ほかと重なっている行の割合(%)で、小数第 1 位まで。`lint` は、リントの指摘の数(整数)。
  `todo` は、`TODO`、`FIXME`、`HACK`、`XXX` の出てきた数(整数。下の「TODO の数え方」)。
- `unavailable` は、変更したファイル(`files`)がある言語のうち、選んだブランチのレポートが 1 つも読めなかった、言語と指標の組。
  言語は `python`、`typescript` の順、指標は `coverage`、`complexity`、`duplication`、`lint` の順(`todo` は、レポートを読まないので、入らない)。
  `unavailable` にある組の `head` は、すべて `null`
  (画面は「未取得」と出す)。`unavailable` になく `head` が `null` のときは、レポートにそのファイルがない(画面は「不明」と出す)。
- `lint` は、レポートに、そのファイルの行がなくても、レポートが読めていて、ツールが、指摘のあるファイルだけを書く形式(ruff)のときは、`0`
  として返す(ESLint は、調べたファイルを全部書くので、行がなければ `null`)。`duplication` は、行がなければ `null`。
- `todo` の `head` と `base` は、読めない(1 MB を超える、文字でない)ときだけ `null`。追加したファイルの `base` は `0`。
- 基準ブランチがないとき、`files` と `unavailable` は空。ブランチがないとき、`branch` と `base` は `null`。

- `freshness` は、読めたレポートのうち、古いかもしれないものの一覧(下の「成果物の鮮度」)。なければ空。指標の数字は、古いかもしれなくても、そのまま返す。

### 成果物の鮮度

判断の決め方は [成果物の鮮度の判定.md](成果物の鮮度の判定.md)。推測であり、断定ではない。テストもツールも、動かさない(constitution I、VII)。

- `freshness` の要素は、言語と指標の組ごとに 1 つ。`unavailable` にある組(レポートが読めない)は入らない。並びは、`unavailable` と同じ(言語、指標の順)。
- `state`: `stale`(変えたコードの時刻が、レポートの時刻より、許す幅を超えて新しい)、`not-covered`(レポートに、変えたファイルが 1 つも入っていない)。両方に当たるときは `stale`。
- `report`: 読んだレポートのパス(リポジトリの直下から)。`basis`: `modified`(作業中のフォルダーのファイルの更新時刻)、`committed`(コミットの時刻)。
- `reportAt`: レポートの時刻(ISO 8601、UTC)。`sourceAt`: 変えたコードの、いちばん新しい時刻。`not-covered` で、取れないときは `null`。
  `behindSeconds`: `sourceAt - reportAt`(秒。整数。負にならない)。`sourceAt` が `null` のときは `null`。
- ポートがつながっていない(`FileTimePort`、`CommitTimePort`)、時刻が取れない、変えたコードが 0 件のときは、その組を `freshness` に入れない。
- 基準の側は、見ない。

### 削除したファイルの TODO

- 削除したファイルで、基準の `todo` が 1 以上のものだけ、`files` に含める。TODO の数の減りを見えるようにするための、TODO だけの例外
  (ほかの指標は、削除したファイルに出さない)。
- その要素は、`status` が `deleted`。`metrics.todo` は `{ "head": 0, "base": N }`、
  ほかの指標のキーは、すべて `{ "head": null, "base": null }`。
- 削除したファイルの言語は、`unavailable` の決め方に入れない(削除したファイルしかない言語に、取れない指標の案内を出さない)。
- 基準の `todo` が 0 のもの、読めないもの(`null`)は、含めない。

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
| Python、TypeScript | 重複コード | `jscpd-report.json`、`reports/jscpd-report.json`、`report/jscpd-report.json` | jscpd の JSON(`statistics` の、ファイルごとの `percentage`) |
| Python | リント | `ruff.json`、`reports/ruff.json` | ruff の JSON(`ruff check --output-format json`) |
| TypeScript | リント | `eslint-lint.json`、`reports/eslint-lint.json`、`eslint.json`、`reports/eslint.json` | ESLint の JSON(`eslint -f json`) |

- Cobertura は、`class` の `filename` と、`line` の `hits` から、実行された行の割合を出す(`line` がないときは `line-rate`)。lcov は、`SF`、
  `LF`、`LH`。
- radon は、関数とメソッドの `complexity` の最大。クラス自体の値は使わない。ESLint は、`complexity` の規則のメッセージの `complexity of N` の最大。
- lizard は、1 行が 1 つの関数で、2 番目の列(CCN)と、7 番目の列(ファイル)を使う。
- jscpd は、`statistics.formats` の中の、言語ごとの `sources`(ファイルの名前が鍵)の `percentage` を、小数第 1 位に丸めて使う。
  重なりの一覧(`duplicates`)は、使わない。jscpd はどの言語にも使えるので、Python と TypeScript で、同じレポートを読む
  (`unavailable` は、言語ごとに出る)。
- ruff は、指摘(配列の要素)の `filename` ごとに、数を数える。空の配列は、指摘が 0 件のレポート。
- ESLint のリントは、`messages` の数を、ファイルごとに数える(エラーも警告も)。`complexity` の規則のメッセージは、複雑度の指標のものなので、数えない。
  `messages` が空のファイルは `0`。`filePath` がないもの、形が違うものは、読み捨てる。
- 形式は、中身で見分ける。`eslint.json` は、複雑度(`complexity` の規則のメッセージがあるとき)と、リントの、どちらにも使える。

### 案内するツール

取れない指標の案内は、画面が出す(サーバーは、`unavailable` だけを返す)。候補は、言語と指標ごとに、おすすめの順に並べ、1 つに「おすすめ」を付ける。
ツールを、この製品が自動で入れることはない(constitution III)。

| 言語 | 指標 | 候補(おすすめが先) | レポートの作り方 |
| --- | --- | --- | --- |
| Python | カバレッジ | pytest-cov(おすすめ)、coverage.py | `pytest --cov --cov-report=xml`、`coverage run -m pytest && coverage xml` |
| TypeScript | カバレッジ | Vitest の v8(おすすめ)、c8、Jest | `npx vitest run --coverage --coverage.reporter=lcov`、`npx c8 --reporter=lcov <テストのコマンド>`、`npx jest --coverage --coverageReporters=lcov` |
| Python | 複雑度 | radon(おすすめ)、lizard | `radon cc -j . > radon.json`、`lizard --csv . > lizard.csv` |
| TypeScript | 複雑度 | ESLint の `complexity`(おすすめ)、lizard | `npx eslint --rule '{"complexity":["warn",0]}' -f json -o eslint-report.json .`、`lizard --csv . > lizard.csv` |
| Python、TypeScript | 重複コード | jscpd(おすすめ) | `npx jscpd . --reporters json --output reports` |
| Python | リント | ruff(おすすめ) | `ruff check --output-format json . > ruff.json` |
| TypeScript | リント | ESLint(おすすめ) | `npx eslint -f json -o eslint-lint.json .` |

候補は、この製品が読める形式のレポートを作るツールだけを並べる(読めない形式のツールは、並べない)。

### TODO の数え方

- 数えるのは、`TODO`、`FIXME`、`HACK`、`XXX` の、文字どおりの出てきた数(合計)。大文字と小文字は区別しない(`GET /api/keywords` と同じ)。正規表現は使わない。
  単語の境は見ないので、`hack` を含む別の語にも当たる(誤検出。数は目印で、証拠ではない)。
- 読むのは、選んだブランチの先頭と、基準から分かれたところの、コミット済みのファイルの文字だけ(git の読み取り。作業中のフォルダーは読まない)。
  追加したファイルの基準は `0`。鍵や認証情報のファイル、1 MB を超えるもの、文字でないもの(`NUL` を含む)は、数えない(`null`)。
- 当たった文字の周りの文は、応答にも、ログにも出さない。出すのは、数だけ。

## `GET /api/iac-diagram`

選んだブランチの、変更した IaC のファイルにあるリソースと、その関係を返す。読むのは、3 つの形式。

- Terraform: `.tf`、`.tf.json`
- CloudFormation: テンプレート(`.json`、`.yaml`、`.yml`、`.template`)。名前ではなく、中身で見つける
- AWS CDK: すでにできている `cdk.out` の `*.template.json`

基準ブランチから分かれたところの中身と、選んだブランチの先頭の中身を、文字として読んで比べる。
`terraform`、`cdk synth` を含め、ほかの道具も、対象のコードも、動かさない(constitution I)。
権限と通信経路の変化の決め方は、[IaCの判定.md](IaCの判定.md)。

| クエリ | 意味 |
| --- | --- |
| `ref`(任意) | 見るブランチ。`/api/change-tree` と同じ決め方 |
| `source`(任意) | 見る形式。`terraform`、`cloudformation`、`cdk`。なければ、`sources` の最初のもの。`sources` が空なら、`null` |

### 200(iac-diagram)

```json
{
  "branch": "feature/iac",
  "base": "main",
  "source": "terraform",
  "sources": ["terraform", "cloudformation"],
  "resources": [
    {
      "id": "infra/aws_security_group.web",
      "type": "aws_security_group",
      "name": "web",
      "kind": "resource",
      "dir": "infra",
      "path": "infra/main.tf",
      "status": "modified",
      "source": null,
      "count": null,
      "notes": ["dynamic"],
      "changes": [
        {
          "name": "ingress[0].cidr_blocks",
          "before": "[\"10.0.0.0/8\"]",
          "after": "[\"0.0.0.0/0\"]",
          "hidden": false
        }
      ],
      "moreChanges": 0,
      "marks": [
        {
          "category": "network",
          "direction": "widened",
          "tone": "red",
          "reasons": ["全世界から、22 番のポート(tcp)へ入れる決めが増えた"]
        }
      ]
    }
  ],
  "edges": [{ "from": "infra/aws_subnet.a", "to": "infra/aws_vpc.main" }],
  "summary": { "permissionWidened": 0, "networkWidened": 1 },
  "notes": {
    "unreadableFiles": 0,
    "secretFiles": 0,
    "truncated": false,
    "unresolvedResources": 1,
    "dataSources": 0,
    "baseMissing": false,
    "cdkOutMissing": [],
    "cdkOutStale": []
  }
}
```

- `source` は、返した形式。`sources` は、この差にある形式(`terraform`、`cloudformation`、`cdk` の順)。
  `terraform` は、変更した Terraform のファイルがあるとき。`cloudformation` は、変更したファイルに、テンプレートがあるとき。
  `cdk` は、`cdk.json` のあるフォルダーか、コミットされた `cdk.out` があるとき。
  `source` を指定して、その形式がなければ、`resources` は空(指定したものを、そのまま返す)。

- `id` は、Terraform は `<フォルダー>/<種類>.<名前>`(モジュールの呼び出しは `<フォルダー>/module.<名前>`)。フォルダーが、リポジトリの直下のときは、`<種類>.<名前>` だけ。
  同じフォルダーの中では、一意。CloudFormation と CDK は、`<ファイルのパス>:<論理 ID>`。
- CloudFormation と CDK の `type` は、`AWS::S3::Bucket` の形。`name` は、CloudFormation は論理 ID。CDK は、
  構成のパス(`ChatStack/ChatFunction`。`Metadata` の `aws:cdk:path` の、末尾の `/Resource` を除いたもの。ないときは、論理 ID)。
  `dir` は、ファイルのあるフォルダー。
- CloudFormation と CDK の入れ子のスタック(`AWS::CloudFormation::Stack`、`AWS::Serverless::Application`)は、`kind` が `module`。
  `source` は、`TemplateURL`、`Location` の文字。
- `kind` は `resource`、`module`。`module` のとき、`type` は `module`、`source` に、書かれた `source` の文字(未解決のときは `null`)。
- `status` は `added`、`modified`、`deleted`、`unchanged`。`deleted` は、基準から分かれたところの中身から読む。
  変更したファイルの中の、変わっていないリソースも `unchanged`。変更のないファイルのリソースは、変更したリソースが指すものだけを `unchanged` で返す(1 段だけ)。
- 更新かどうかは、設定の値(空白、並び、コメントを除いた、決まった形)の違いで決める。
- `path` は、リソースが書かれたファイル(削除は、基準の側のファイル)。
- `count` は、`count` が数で書かれているときの数(1 を含む)。書かれていない、数でないときは `null`。
- `notes` は、決められなかったことの印。`count`(数でない `count`)、`for-each`(展開していない。`Fn::ForEach` を含む)、`dynamic`(`dynamic` ブロックを展開していない)、
  `unresolved`(未解決の値を含む)、`macro`(CloudFormation の `Transform` を使うテンプレート。展開したあとの姿とは違うことがある)。
  なければ空。
- `changes` は、`modified` は前後の差、`added` は `after` だけ、`deleted` は `before` だけを持つ(ほかは `null`)。50 まで。超えた数が `moreChanges`。
  `unchanged` は空。値は、`[...]`、`{...}` は、決まった形の JSON 文字。未解決の値は、`(未解決) <式の文字>`(200 文字まで)。
  `hidden` は、秘密らしい設定の名前(`password`、`secret`、`token`、`key`、`credential` などを含む)で、値を伏せたとき `true`。
  伏せたときは `before` と `after` が `null` で、`name` だけで、違いがあることを示す。
- `marks` は、権限(`permission`)と通信経路(`network`)の変化。`direction` は `widened`(広がった、開いた)、`narrowed`(狭まった、閉じた)。
  `tone` は、`widened` なら `red`、`narrowed` は、危険が残れば `yellow`、なくなれば `green`。`reasons` は、変化を、平らな言葉で説明した文(5 まで)。
  変化がなければ、空の配列。1 つのリソースに、`category` ごとに最大 1 つ。
- `edges` は、設定が、別のリソースを指す関係。`from` が使う側。同じ組は 1 つ。自分自身への線と、図にないリソースへの線は、返さない。
  `depends_on` の指す先も含む。変更のないファイルから足したリソースから出る線は、返さない(1 段だけ)。
- `summary.permissionWidened`、`summary.networkWidened` は、`direction` が `widened` の `marks` を持つリソースの数。
- `notes.unreadableFiles`: 読めなかったファイル(1 MB を超える、形が読み取れない)の数。`notes.secretFiles`: 秘密を含みうるファイル
  (`.tfstate`、`.tfstate.backup`、`.tfvars`、`.tfvars.json`、`.auto.tfvars`)の、変更したものの数。読まない。鍵や認証情報のファイル(constitution II)は、
  読まず、数えない。
- `notes.truncated`: リソースが 200 を超えて、省いたとき `true`。変更したリソースが先に残る。
  変更した Terraform のファイルを 300 より多く、読まなかった分は、`unreadableFiles` に入れる。
- `notes.unresolvedResources`: `notes` が空でないリソースの数。`notes.dataSources`: データ(`data`)の数(箱にしない。Terraform だけ)。
- `notes.baseMissing`: CDK で、基準から分かれたところに `cdk.out` がなく、差を比べていないとき `true`。このとき、すべてのリソースが `unchanged` で、`marks` は空。
- `notes.cdkOutStale`: CDK で、先頭の `cdk.out` が、アプリのコードの変更より前に作られたようなフォルダーの一覧(古いかもしれない。推測)。
  要素は `{ "dir": ".", "out": "cdk.out", "basis": "modified", "outAt": "…", "sourceAt": "…", "behindSeconds": 7200 }`
  (`basis` と時刻の意味は、`GET /api/metrics` の `freshness` と同じ。
  決め方は [成果物の鮮度の判定.md](成果物の鮮度の判定.md) の「`cdk.out`」)。5 まで。なければ空。図は、そのまま返す。
- `notes.cdkOutMissing`: CDK で、先頭の `cdk.out` がなかったフォルダー(`cdk.json` のあるフォルダー。リポジトリの直下は `.`)。5 まで。なければ空。
  画面は、これから、`cdk synth` の案内を出す。サーバーは、動かさない。
- 基準ブランチがないとき、`resources` と `edges` は空、`summary` と `notes` は 0 と `false`。ブランチがないとき、`branch` と `base` は `null`。
- 変更した Terraform のファイルがないとき、`resources` は空。

### エラー(iac-diagram)

| 状態 | 本文 | 条件 |
| --- | --- | --- |
| 400 | `{"error":"unknown-branch"}` | `ref` が一覧にない |
| 400 | `{"error":"unknown-source"}` | `source` が、3 つの値のどれでもない |
| 503 | `{"error":"no-target"}` | `TARGET_REPO` がない |
| 500 | `{"error":"git-failed"}` | git が失敗した。中身は書かない |

### 読み方の決まり(iac-diagram)

#### Terraform

- 読むファイルは、変更にある Terraform のファイルと、その同じフォルダー(直下だけ)にある、変更のない Terraform のファイル。
  フォルダーは 20 まで、1 フォルダーの変更のないファイルは 50 まで。すべて、git が返した、リポジトリの中のパス。読み方は、`git cat-file blob` と `git ls-tree`(読み取り)。
- 1 ファイルの上限は 1 MB。100 ファイルの変更を、3 秒以内に返す(同時に読む数を絞る)。
- 同じフォルダーの変数(`variable` の `default`)、ローカル値(`locals`)のうち、文字、数、真偽、それらの一覧と対応で書かれたものは、置き換えて読む。
  それ以外(関数、条件、`for`、データ、別のフォルダーの値)は、未解決とする。`jsonencode(...)` は、中の値をそのまま読む。
  `aws_iam_policy_document` のデータは、文が書かれていれば、権限の決めとして読む。
- リソースの突き合わせは、`id` で行う。

#### CloudFormation

- 読むのは、変更にある `.json`、`.yaml`、`.yml`、`.template` のうち、中身がテンプレートのもの(見つけ方は、[IaCの判定.md](IaCの判定.md))。
  `node_modules`、`cdk.out`、ロックファイル、鍵や認証情報のファイルは、読まない。テンプレートは、ほかのファイルを、たどらない。
- 読む数は 300 まで(超えた分は `notes.unreadableFiles`)、1 ファイルは 1 MB まで。同時に読む数は 8。
  YAML は、上限つきで読む(エイリアスの数、節の数、入れ子の深さ。[IaCの判定.md](IaCの判定.md))。超えた、読み取れない、未知のタグがあるファイルは、`notes.unreadableFiles` に数える。
- `notes.secretFiles` は、Terraform のときだけ数える(CloudFormation は 0)。

#### AWS CDK

- 読むのは、`cdk.json` のあるフォルダーの `cdk.out`(`cdk.json` の `output` があれば、それ)の直下の `*.template.json`。リポジトリの中の、git が返したパスだけ。
- 先頭は、選んだブランチが、作業中のフォルダーでチェックアウトされているとき、作業中のフォルダーの `cdk.out` を先に読む。なければ、先頭のコミットの `cdk.out`。
  基準は、基準から分かれたコミットの `cdk.out` だけ。作業中のフォルダーのファイルは、`GitPort` とは別の口(`WorkTreePort`)で読み、読み取りだけをする。
  リポジトリの外を指すシンボリックリンク、普通でないファイル、大きなファイルは、読まない(constitution II)。
- `cdk synth` は、動かさない。先頭の `cdk.out` がないフォルダーは、`notes.cdkOutMissing` に入れる。

#### 共通

- 返す文字は、JSON の文字列。画面は、HTML として解釈しない(constitution II)。ソースの中身は、ログとエラーに書かない。

## `GET /api/keywords`

選んだブランチの、変更したファイルにある「注意キーワード」(バグや劣化を招きやすい書き方の目印)を、数えて返す。
基準から分かれたところの数と比べ、増減も返す。文字として読むだけで、対象のコードは動かさない(constitution I)。

| クエリ | 意味 |
| --- | --- |
| `ref`(任意) | 見るブランチ。`/api/change-tree` と同じ決め方 |

### 200(keywords)

```json
{
  "branch": "feature/keywords",
  "base": "main",
  "files": [
    {
      "path": "lib/runner.py",
      "language": "python",
      "keywords": [
        { "keyword": "eval", "category": "dynamic-exec", "head": 1, "base": 0 },
        { "keyword": "subprocess", "category": "os-command", "head": 3, "base": 2 }
      ]
    }
  ],
  "summary": [
    { "keyword": "eval", "category": "dynamic-exec", "head": 1, "base": 0 },
    { "keyword": "subprocess", "category": "os-command", "head": 3, "base": 2 }
  ],
  "notes": { "truncated": false, "unreadableFiles": 0 }
}
```

- `files` は、変更したファイルのうち、対応する言語(Python は `.py`、TypeScript は `.ts`、`.tsx`、`.mts`、`.cts`)で、
  基準か選んだブランチのどちらかに、注意キーワードがあるもの。削除したファイルも含める(`head` は 0)。並びは、変更ツリーと同じ(パスの順)。
  300 を超えるときは、パスの順の先頭から 300 のファイルだけを調べ、`notes.truncated` が `true`。鍵や認証情報のファイルは、読まず、含めない。
- `keywords` と `summary` の要素の `head` は、選んだブランチでの出現数、`base` は、基準から分かれたところでの出現数。
  追加したファイルの `base` は 0。どちらかが 1 以上のものだけを含める(両方 0 のものは、含めない)。
- `keywords` は、ファイルの中の、`summary` は、`files` 全体の合計。どちらも、危険度の順(下の表の、分類の順、分類の中の順)に並べる。
  画面に出す数の上限は、画面が決める(API は、全部返す)。
  並びは、いつも、下の表の初期の順(`POST` で自分の分類を足したときは、その分類が最後)。利用者が選んだ順への並べ替えは、画面が、ブラウザに覚えた順で行う(`docs/設定.md`。API は、順を受け取らない)。
- `keyword` は、キーワードの名前(下の表の「キーワード」)。`category` は、分類の名前。画面の説明の文は、画面に置く(API は、名前と数だけ)。
  同じ名前のキーワードは、言語が違っても 1 つにまとめて数える。
- 数えるのは、ソースの文字の、決まった書き方に当たった数(コメントと文字列の中も数える。`docs/機能-注意キーワード.md` に、誤検出の限りを書く)。
  当たった文字そのもの(パスワードらしき文字列の中身など)は、返さない(constitution II)。
- `notes.unreadableFiles` は、1 MB を超える、または、読めなかったファイルの数。そのファイルは、`files` に含めない。
- 基準ブランチがないとき、`files` と `summary` は空。ブランチがないとき、`branch` と `base` は `null`。

### `POST /api/keywords`(利用者が編集した一覧で数える)

`GET` と同じ応答を返す。違いは、数えるキーワードの一覧を、利用者が編集したもの(標準のキーワードを外す、自分のキーワードを足す)にできること。
本文の JSON で、編集を渡す。対象のリポジトリには書かず、読むだけ(`POST` にしたのは、本文が、URL に載せるには長くなりうるため)。
クエリは `ref`(`GET` と同じ)。`Content-Type` は `application/json`。

```json
{
  "disabled": ["subprocess"],
  "custom": [
    {
      "keyword": "subprocess.run",
      "category": "os-command",
      "language": "python",
      "text": "subprocess.run("
    }
  ]
}
```

- `disabled`: 数えない、標準のキーワードの名前の配列(上の一覧にある名前だけ。ないと 400)。重なりは 400。省くと空。
- `custom`: 足すキーワードの配列。省くと空。
  - `keyword`: 名前。画面に出る。1〜40 文字。
  - `category`: 分類。標準の分類の名前(`os-command` など)か、自分の分類(`x:` に、分類の名前 1〜30 文字を続ける。例: `x:移行対象`)。
  - `language`: `all`(どの言語でも)、`python`、`typescript`。
  - `text`: 探す文字。1〜100 文字。**そのままの文字**として探す(大文字・小文字を区別せず、重ならずに数える)。正規表現としては読まない(`.` や `(` は、ただの文字)。
- 入力の決まり(守られないと 400 `invalid-settings`)。
  - `keyword`、`text`、自分の分類の名前は、空白だけでなく、改行などの制御文字を含まない。
  - `keyword` は、標準のキーワードの名前と、ほかの `custom` の名前と、重ならない。`text` は、同じ `language` の中で重ならない。
  - `custom` は 50 件まで。本文は 64 KB まで。上にない項目があっても 400。
- 並び(応答の `keywords` と `summary`): 標準の分類は、上の一覧の順。自分の分類は、そのあと、`custom` に最初に出た順。
  分類の中は、標準のキーワード、そのあとに、`custom` の順。
- 数えるときは、選んだブランチと、基準の**どちらも**、編集した一覧を使う(外したものは、どちらも数えない)。
- 自分のキーワードの `category` は、応答でも、その名前のまま返る(`x:移行対象`)。当たった文字は、返さない。

### エラー(keywords)

| 状態 | 本文 | 条件 |
| --- | --- | --- |
| 400 | `{"error":"unknown-branch"}` | `ref` が一覧にない |
| 503 | `{"error":"no-target"}` | `TARGET_REPO` がない |
| 500 | `{"error":"git-failed"}` | git が失敗した。中身は書かない |
| 400 | `{"error":"invalid-settings"}` | `POST` の本文が、上の決まりに合わない(本文は、書き写さない) |
| 415 | `{"error":"unsupported-media-type"}` | `POST` の `Content-Type` が `application/json` でない |

### 注意キーワードの一覧

分類は、危険度の高い順。分類の中も、高い順。キーワードの当たりは、次の書き方(Python は `py`、TypeScript は `ts`)。
分類ごとの、危険な理由の順位づけは、`docs/機能-注意キーワード.md` に書く。

| 順位 | 分類(`category`) | キーワード(`keyword`) と 当たる書き方 |
| --- | --- | --- |
| 1 | 動的な実行(`dynamic-exec`) | `eval`(py、ts: `eval(`)、`exec`(py: `exec(`)、`new Function`(ts: `new Function(`)、`vm.run`(ts: `vm.runIn…(`)、`__import__`(py: `__import__(`) |
| 2 | OSコマンド(`os-command`) | `subprocess`(py: `subprocess`)、`os.system`(py: `os.system(`、`os.popen(`)、`child_process`(ts: `child_process`)、`execSync`(ts: `execSync(`、`spawnSync(`、`execFileSync(`) |
| 3 | 逆シリアライズ(`deserialization`) | `pickle`(py: `pickle`)、`marshal`(py: `marshal.load(`、`marshal.loads(`)、`yaml.load`(py: `yaml.load(`)、`deserialize`(ts: `deserialize(`) |
| 4 | クエリ(SQL)(`sql`) | `SELECT`(`SELECT … FROM` が同じ行にある)、`INSERT`(`INSERT INTO`)、`UPDATE`(`UPDATE … SET` が同じ行にある)、`DELETE`(`DELETE FROM`)、`execute`(py: `.execute(`、`.executemany(`、`.executescript(`。ts: `$queryRawUnsafe`、`$executeRawUnsafe`) |
| 5 | 秘密情報らしき文字列(`secret`) | `PRIVATE KEY`(秘密鍵の見出し行)、`AKIA…`(AWS のアクセスキー ID の形)、`password =`(`password`、`passwd`、`pwd` で始まる名前に、文字列を代入)、`secret =`(`api_key`、`secret`、`token` で始まる名前に、8 文字以上の文字列を代入) |
| 6 | 暗号・乱数(`crypto`) | `TLS検証の無効化`(py: `verify=False`。ts: `rejectUnauthorized: false`)、`md5`、`sha1`、`ECB/DES/RC4`、`random`(py: `random.random(`、`randint(`、`choice(` など。ts: `Math.random(`) |
| 7 | 外部への通信(`network`) | `requests`(py: `requests.`)、`urllib`(py)、`socket`(py)、`fetch(`(ts)、`axios`(ts)、`WebSocket`(ts) |
| 8 | ファイルアクセス(`file`) | `open(`(py: 組み込みの `open(`)、`shutil`(py)、`os.remove`(py: `os.remove`、`unlink`、`rmdir`、`rename`、`makedirs`)、`readFile`(ts: `readFile`、`readFileSync`)、`writeFile`(ts: `writeFile`、`appendFile`、`createWriteStream` で始まる名前)、`unlink`(ts: `unlink`、`unlinkSync`、`rmdir`、`rmSync`) |
| 9 | DB接続(`db`) | `connect(`(`.connect(`)、`sqlite3`(py)、`psycopg`(py)、`create_engine`(py)、`createPool`(ts: `createPool`、`createConnection`)、`PrismaClient`(ts) |
| 10 | 並行処理(`concurrency`) | `threading`(py)、`multiprocessing`(py)、`asyncio`(py)、`worker_threads`(ts: `worker_threads`、`new Worker(`)、`Promise.all`(ts: `Promise.all(`)、`setInterval`(ts: `setInterval(`) |
| 11 | 例外処理(`exception`) | `except: pass`(py: `except` のあとに `pass` だけ)、`catch {}`(ts: 中身が空の `catch`)、`except:`(py: 型のない `except:`)、`except Exception`(py: `Exception`、`BaseException`)、`catch`(ts) |
| 12 | キャッシュ(`cache`) | `lru_cache`(py: `lru_cache`、`functools.cache`)、`redis`、`memoize` |

- 当たりは、標準のキーワードも、自分のキーワードも、**大文字・小文字を区別しない**(`SELECT`、`select`、`Select` は同じ)。選んだブランチと基準の、どちらも同じ。
  そのぶん、別の意味の名前(`Open`、`Query` という変数名など)にも当たる(誤検出が増える)。大文字・小文字は、ロケールに依らず、決まった方法でそろえる(トルコ語の `ı` などで、結果が変わらない)。
- 一覧は、利用者が、画面で編集できる(標準のキーワードを外す、自分のキーワードを足す)。編集は、ブラウザに覚え、`POST` で渡す。
- 一覧の足し方: 分類かキーワードを足すのは、画面と API の同じ PR。順位は、表の順で決まる(足す位置が、危険度)。
- 言語を足すときは、言語ごとの当たる書き方を、同じキーワードの名前の下に足す。API の形は、変わらない。
- 1 行の中の 200 文字までしか見ない書き方がある(`SELECT … FROM`、`UPDATE … SET`)。長すぎる 1 行は、当たらないことがある。

## `GET /api/worktrees`

対象のリポジトリの、作業ツリー(worktree)の一覧。ブランチの選択とは別に、「どのフォルダーで、どのブランチを編集しているか」を出すための API。
git の読み取りのサブコマンドは使わず、`.git` と、元のリポジトリの `.git` の中(`HEAD`、`worktrees/<名前>/`)を、ファイルとして読むだけ。

クエリは、ない。

### 200(worktrees)

```json
{
  "current": {
    "id": "/home/u/work/rsv-feat9",
    "repo": "rsv",
    "name": "rsv-feat9",
    "kind": "linked",
    "ref": "feat/009-kiro-crew-embed",
    "detached": null
  },
  "repos": [
    {
      "name": "rsv",
      "worktrees": [
        { "id": "/home/u/work/rsv", "name": "rsv", "main": true, "ref": "main", "detached": null, "selectable":
        true },
        { "id": "/home/u/work/rsv-feat9", "name": "rsv-feat9", "main": false, "ref": "feat/009-kiro-crew-embed",
        "detached": null, "selectable": true },
        { "id": "/home/u/work/rsv-old", "name": "rsv-old", "main": false, "ref": null, "detached": "a1b2c3d",
        "selectable": false }
      ]
    }
  ],
  "problem": null
}
```

| フィールド | 意味 |
| --- | --- |
| `current` | 開いているフォルダー。`kind` は、ふつうのリポジトリなら `plain`、作業ツリーなら `linked`。問題があるとき(`problem`)は `null` |
| `current.ref` | そのフォルダーの `HEAD` が指すブランチ。特定のコミットを指す(detached)ときは `null` |
| `current.detached` | detached のときの、短いコミットの名前(7 文字)。そうでないとき `null` |
| `repos` | 元のリポジトリごとのグループ。グループの中は、元のリポジトリのフォルダーが先、残りは名前の順 |
| `repos[].name` | 元のリポジトリのフォルダーの名前(元のフォルダーがない bare のときは、`.git` の親の名前) |
| `repos[].worktrees[].id` | フォルダーの絶対パス。画面が、次に開くフォルダーとして渡す |
| `repos[].worktrees[].selectable` | サーバーが開けるか。許す範囲の外のフォルダー、消えたフォルダーは `false`(名前とブランチは出す) |
| `problem` | 開けない理由。下の表。なければ `null` |

`problem` の値:

| 値 | 意味 |
| --- | --- |
| `pointer-not-visible` | `.git` ファイルが指す、元のリポジトリの `.git` が見えない(コンテナに、元のリポジトリを渡していない、など) |
| `pointer-invalid` | `.git` ファイルの指す先が、この作業ツリーを指し返していない、または作業ツリーの形ではない |
| `not-a-repo` | git のリポジトリではない |
| `not-allowed` | 許す範囲([設定.md](設定.md))の外 |
| `not-found` | フォルダーがない |

`problem` があるとき、ほかの `/api/*`(変更ツリー、差分、クラス図、指標、注意キーワード)は、`503` を、`{"error":"<problem の値>"}` で返す。
画面は、値ごとに、直し方の文を出す(500 にしない)。

### 作業ツリーの決まり

1. 開くフォルダーは、作業ツリーでもよい。`.git` がファイルのとき、`gitdir: <絶対パス>` の先を、元のリポジトリの `.git/worktrees/<名前>` として読む。
   編集中のブランチは、そのフォルダーの `HEAD`。detached のときは、短いコミットの名前を出し、その旨を画面に書く。
2. 読んでよいパスは、開くフォルダーと、その `.git` の指す、元のリポジトリの `.git` だけ。
   `.git` ファイルの指す先は、元のリポジトリの `.git/worktrees/<名前>/gitdir` が、このフォルダーの `.git` を指し返すときだけ認める
   (git 自身が作る、双方向の印)。指し返さない `.git`(別のリポジトリを指すように書かれたもの)は、`pointer-invalid` で断る。
3. 指標のレポート(`coverage.xml` など)は、選んだブランチが、チェックアウトされているフォルダーの作業中のファイルから読む。
   開いたフォルダーの `HEAD` が選んだブランチなら、開いたフォルダー。別の作業ツリーでチェックアウトされていれば、その作業ツリー
   (`.git/worktrees/*/HEAD` で探す。許す範囲の中にあるときだけ)。どこにもなければ、コミットされたレポートだけを読む。
4. 元のリポジトリのフォルダー(メインの作業ツリー)も、ブランチがチェックアウトされていれば、同じ決まりで選ばれる。
5. 作業ツリーの一覧(`repos`)は、`.git` と、元のリポジトリの `.git/worktrees/*` から作る。`git worktree` は使わない(`check:read-only` を変えない)。

## Kiro Crew の App(`sabun-miru`)

Kiro Crew に組み込む、主な形。`pnpm run app:package` が、`dist-app/sabun-miru` に、次のフォルダーを作る。
利用者は、`kirocrew app install <そのフォルダーの絶対パス>` で入れる(手順は [Kiro-Crewへの登録.md](Kiro-Crewへの登録.md))。

| ファイル | 中身 |
| --- | --- |
| `app.json` | App の定め(下の表) |
| `ui/index.mjs` | 画面(右パネルのタブと、App のページで同じ)。ダッシュボードの React で描かれる部品 1 つ。中身は Shadow DOM の中の Preact |
| `backend/sabun-miru-app.mjs` | バックエンド。画面以外のすべて(解析の wasm も)を含む 1 ファイル。実行時の依存はない |
| `README.md` | このフォルダーの説明 |

`package.json` と `node_modules` は置かない。App Kit は、バックエンドの起動の前に、`package.json` があり `node_modules` がないフォルダーで
`npm install --production` を動かす(manifest-reference.md「backend」)。置かなければ、利用者のマシンで、何も入れない。

### `app.json`

| 項目 | 値 |
| --- | --- |
| `name` | `sabun-miru` |
| `ui.entry`、`ui.pages` | `index.mjs`、`/apps/sabun-miru`(ページ。チャットに結びつかない) |
| `contributes.panelTabs` | 1 つ(`id: sabun-miru`、`entry: index.mjs`)。チャットの右パネルのタブ |
| `backend` | `entryPoint: backend/sabun-miru-app.mjs`、`type: node`、`port: auto`、`healthCheck: /health` |
| `permissions.api` | `["/api/chat/slots"]` だけ(チャットの作業フォルダーを読むため。下の「開く対象」) |
| `minKiroCrewVersion` | `0.18.0` |

### バックエンドの API

ダッシュボードの画面は、ゲートウェイの逆プロキシ `/apps/sabun-miru/api/<道>` に、ふつうの `fetch` で送る(ダッシュボードのログインで認証される)。
ゲートウェイは、バックエンドに `/api/<道>` として、署名(`X-KiroCrew-Proxy-V2` と `X-KiroCrew-Proxy-Nonce`)を付けて渡す。
バックエンドは、`KIROCREW_PROXY_SECRET` で署名を確かめ、合わない要求と、同じ nonce の 2 度目を、`401` で断る(App Kit api-reference.md「Reverse
Proxy Authentication」)。

| 方法と道 | 署名 | 中身 |
| --- | --- | --- |
| `GET /health` | 要らない | `{"status":"ok"}`。中身は返さない |
| `GET /api/resolve?repo=<絶対パス>` | 要る | 開く対象。`{"repo","name","folder","kind","ref","detached","base"}`。開けないときは `{"error":"<problem の値>","message":"<直し方つきの文>"}`(状態は 200) |
| `GET /api/repos` | 要る | 許す範囲の中のリポジトリ。`{"repos":[<WorktreeGroup>...]}`(形は `/api/worktrees` の `repos` と同じ) |
| `GET /api/change-tree` など | 要る | 上の各節の API。クエリに `repo=<絶対パス>` を足す。ほかのクエリと応答は、変わらない |

- `repo` は、要求ごとに、許す範囲([設定.md](設定.md)「App の設定」)と、作業ツリーの決まりで確かめ直す。確かめに通らないときは `503` と `{"error":"<problem の値>"}`。
- `repo` がないときは `400 {"error":"no-repo"}`、知らない道は `404`、GET と POST のほかは `405`、64 KB を超える本文は `413`。
- 応答は、いつも `application/json`、`Cache-Control: no-store`、`X-Content-Type-Options: nosniff`。
- `base` は、`origin/HEAD`、`main`、`master` の順に、手元にあるもの(変更ツリーの基準と同じ)。
- 選んだブランチ(`ref`)が、別の作業ツリーで開かれているときは、その作業ツリーで答える(「作業ツリーの決まり」3)。
- 待ち受けは、`127.0.0.1` の、ゲートウェイが渡す `PORT` だけ。

### 開く対象(画面)

画面は、次の順に、開くフォルダーを決める。

1. 利用者がタブで選んだフォルダー(フォルダーの欄、作業ツリーの一覧、リポジトリの一覧)。チャットごとに、ブラウザの `localStorage`
   (`rsv.app-target:<セッションの鍵>`)に覚える。「このチャットの作業フォルダーに戻す」で、消す。
2. そのチャット(セッション)の作業フォルダー。右パネルのタブは、`useAppInfo().session.sessionKey` でチャットを知る
   (App Kit getting-started.md「useAppInfo().session」。渡されるのは鍵だけで、フォルダーは含まない)。
   画面は、チャットの一覧 `GET /api/chat/slots`(配列)を、`useAppApi()` で読み、その鍵の行の `project` を、作業フォルダーとする
   (`permissions.api` の `/api/chat/slots` が要る)。1 つのチャットの記録 `GET /api/chat/slots/<鍵>` には、`project` がない
   (Kiro Crew 0.18.0 の `dashboard/slot_projection.py` と `chat_api/slot_detail.py` で確かめた。一覧の行の項目は、App Kit
   の文書に列挙されていない)。
3. どちらもないとき(読めない、App のページから開いた): フォルダーの欄と、リポジトリの一覧を出し、選ばせる。

画面は、どこから決めたか(「選んだフォルダー」「このチャットの作業フォルダー」)と、何と何を比べているか
(例: `作業ツリー wt-x の feat/x ↔ 基準 main`)を、いつも出す。

## MCP サーバー(`sabun-miru-mcp`。副の形)

Kiro Crew の App とは別の、副の形。Kiro Crew などの MCP クライアントが、標準入出力(stdio)で起動する(`pnpm run build:mcp` の
`dist/sabun-miru-mcp.mjs`)。App を入れたときは、要らない。画面(Sabun-miru)を、MCP Apps(SEP-1865、`ui` 拡張、2026-01-26)の
`ui://` のリソースとして返す。HTTP の待ち受けは、持たない。既存の `/api/*` は、サーバーの中で、そのまま呼ぶ(Hono の `fetch`)。
API の形(上の各節)は、変わらない。

- プロトコル: JSON-RPC 2.0 を、1 行 1 メッセージで。`initialize`、`ping`、`tools/list`、`tools/call`、`resources/list`、
  `resources/read`。
  `initialize` は、クライアントの `protocolVersion` が、`2024-11-05`、`2025-03-26`、`2025-06-18`、`2025-11-25` のどれかなら、それを返し、
  そうでなければ `2025-06-18` を返す。`capabilities` は `tools` と `resources`。
  `ui` 拡張を持つクライアントにも、持たないクライアントにも、同じに応える(持たなければ、文字だけが使われる)。
- 実装は、MCP の SDK を使わない(理由は [技術スタック.md](技術スタック.md))。

### リソース `ui://sabun-miru/app`

| 項目 | 値 |
| --- | --- |
| `mimeType` | `text/html;profile=mcp-app` |
| 中身(`text`) | 画面の HTML 1 枚(スクリプトと CSS を埋め込む。外部の読み込みはない) |
| `_meta.ui.csp` | すべて空(外部への通信、外部の読み込み、入れ子の iframe を、許さない) |
| `_meta.ui.prefersBorder` | `true` |

`resources/read` は、この URI だけを受ける。ほかは `-32002`(リソースがない)。

### ツール `open_sabun_miru`

| 項目 | 値 |
| --- | --- |
| `_meta.ui.resourceUri` | `ui://sabun-miru/app` |
| `_meta.ui.visibility` | `["model","app"]` |
| 入力 `repoPath`(任意) | 開くフォルダーの絶対パス。作業ツリーでもよい。省略すると、クライアントが伝えた作業フォルダー(MCP の `roots/list` の先頭)、なければ `SABUN_MIRU_DEFAULT_REPO`、なければ、このサーバーを起動したフォルダー |
| 入力 `ref`(任意) | 最初に見るブランチ。省略すると、そのフォルダーの `HEAD` のブランチ |
| 読み取り専用 | `readOnlyHint: true` |

`repoPath` の中のフォルダー(リポジトリの中の、サブフォルダー)を渡したときは、上へたどって、`.git` のあるフォルダーを開く。

成功の結果:

```json
{
  "content": [{ "type": "text", "text": "Sabun-miru を開きました: rsv(作業ツリー rsv-feat9)、ブランチ feat/009-kiro-crew-embed"
  }],
  "structuredContent": {
    "repo": "/home/u/work/rsv-feat9",
    "name": "rsv",
    "kind": "linked",
    "ref": "feat/009-kiro-crew-embed",
    "detached": null
  },
  "_meta": { "ui": { "resourceUri": "ui://sabun-miru/app" } }
}
```

失敗の結果は、`isError: true`、`content` に日本語の説明(直し方つき)、`structuredContent` に `{"error":"<problem の値>"}`
(`/api/worktrees` の `problem` と同じ値)。画面も、この結果を受けて、同じ説明を出す。説明に、ソースの中身は書かない。

### ツール `sabun_miru_api`(画面の専用)

| 項目 | 値 |
| --- | --- |
| `_meta.ui.visibility` | `["app"]`(モデルには見せない) |
| 入力 `repo` | `structuredContent.repo` か、`/api/worktrees` の `id` |
| 入力 `method` | `GET` か `POST` |
| 入力 `path` | `/api/change-tree`、`/api/file-diff`、`/api/class-diagram`、`/api/iac-diagram`、`/api/metrics`、`/api/keywords`、`/api/worktrees` のどれか(ほかは、`status: 404`) |
| 入力 `query`(任意) | 文字から文字への対応。`ref`、`path`、`view` など、各 API のクエリ |
| 入力 `body`(任意) | `POST /api/keywords` の本文(JSON の値) |

結果の `structuredContent` は `{"status": <HTTP の状態>, "body": "<応答の本文(JSON の文字)>"}`。
`isError` は使わない(API のエラーは、`status` と `body` で、これまでの契約のまま返す)。
サーバーは、呼ぶたびに、`repo` を、許す範囲と作業ツリーの決まりで確かめ直す。確かめに通らないときは、`status: 503` と、`{"error":"<problem の値>"}`。
`query` に `ref` があり、その `ref` が、別の作業ツリーでチェックアウトされているときは、その作業ツリーで答える(上の「作業ツリーの決まり」3)。

### 読み取り専用

MCP サーバーも、constitution I のとおり。開いたリポジトリには読むだけで、書かない。対象のコードは動かさない。
ネットワークは、待ち受けも、外への通信もしない。外部コマンドの起動は、`src/adapters/git.ts` の `git` だけ(既存のまま)。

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

注意キーワードは、ソースの文字を、決まった書き方(正規表現)で数えるだけ。コードの意味は調べない(コメントと文字列の中の当たりも数える)。
読むのは、`/api/change-tree` の変更にあるファイルのうち、対応する言語で、鍵や認証情報でないものを、基準から分かれたところと、
選んだブランチの先頭から、`git cat-file blob` で読んだ文字だけ(作業中のフォルダーは読まない)。1 ファイルの上限は 1 MB で、
読む数は 300 まで。当たった文字そのものは、返さず、ログにも書かない(constitution II)。分類とキーワードの表は、対象のコードに書き込まない、コードに置いた決まった一覧(データ)。

IaC の構成図は、Terraform のファイルを、文字として読んで、形だけを調べる。`terraform` を含め、対象のコードと道具は動かさない(constitution I)。
状態のファイル(`.tfstate`)と変数の値のファイル(`.tfvars`)は、秘密を含みうるので、読まない。秘密らしい設定の値は、返さない(constitution II)。
CloudFormation と AWS CDK は、同じ形(`resources`、`edges`、`marks`)で、この API に足した。形式は、`source` で選ぶ。
`cdk synth` は、対象の任意のコードを動かすので、動かさない。すでにできている `cdk.out` を読む。動かすボタンは、constitution の改正と、
人の判断が要る([IaCの判定.md](IaCの判定.md)の「開いた問い」)。

作業ツリーの一覧は、`git worktree list` を使わず、`.git/worktrees/<名前>/{gitdir,HEAD}` を読んで作る。
`check:read-only` は、`worktree` を git の書き込み系として止めている。規則をゆるめず、ファイルの読み取りで足りるので、そうした。
