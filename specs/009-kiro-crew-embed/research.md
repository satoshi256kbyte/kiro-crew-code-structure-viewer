# Research: Kiro Crew への組み込み

調べたもの: Kiro Crew の `docs/mcp-apps.md`(0.18.0)、SEP-1865(Stable 2026-01-26)の `apps.mdx`。

## Kiro Crew の描き方(枠の条件)

| 条件 | 出典 | この機能への効き方 |
| --- | --- | --- |
| command で起動する stdio のサーバーだけが、画面を出せる | mcp-apps.md「Adding a server」 | 1 つ目の入口(`sabun-miru-mcp`)は stdio。URL 型にしない |
| サーバーの **Share** スイッチ(`mcp_gateway.stub_servers`)を入れて、launch を承認する | 同「Enabling it」 | 登録の手順に書く |
| 画面は、1 つの `null` オリジンの iframe。`sandbox="allow-scripts allow-forms"`。`allow-same-origin` なし | 同「Deviations」 | `localStorage`、cookie が使えない。画面の「使わない」指標の選びは、枠の中では覚えない(下の「決めたこと」) |
| 画面の CSP は、拒否から始まり、`https://` だけ足せる。`frameDomains`、`connectDomains` も `https://` のみ | 同「Security posture」 | 127.0.0.1 の iframe、`fetch` は使えない。案 (b) は退ける |
| `ui/initialize` が、唯一の入口。`sandbox-*` の通知は来ない | 同 | 画面は、`ui/initialize` → `ui/notifications/initialized` で始める |
| 画面から、サーバーの、`visibility` に `app` を含むツールを呼べる(`serverTools`)。許可の確認は出ない | 同「On KAS」、SEP「Visibility」 | 画面専用のツールに API を載せる |
| `ui/notifications/tool-result` で、`structuredContent` が画面に来る | SEP「Data Passing」 | 開く対象(フォルダー、ブランチ)を、これで渡す |
| ツールの定義の `_meta.ui.resourceUri` を、サーバーの起動時に集める。結果に `_meta` がなくても描く | 同「What a server must do」 | 定義と結果の両方に付ける |
| `resources/read` は、10 秒の期限。失敗すると文字だけ | 同「How a render actually reaches」 | 画面の HTML は、起動時に作って、メモリに持つ |
| `styles.variables` は、来るとは限らない | 同 | 画面は、自分の色を持つ。ホストの色は使わない |
| 右パネルは、`dashboard.mcp_app_panel=true`。枠は、作り直すと、状態を失う | 同「Where apps render」 | 開いている対象と選んだブランチは、画面の状態。作り直されたら、`tool-result` をもう一度受けて、初期に戻る |
| Preview タブは、`dashboard.browser_local_origins` の接続先だけ | 依頼の文 | 代わりの方法として、登録の文書に書く |

## 作業ツリーの仕組み(git)

| 事実 | 確かめた方法 |
| --- | --- |
| 作業ツリーの `.git` は、`gitdir: <絶対パス>` の 1 行のファイル。指す先は、`<元>/.git/worktrees/<名前>` | `git worktree add` で作って、`cat .git` |
| 指す先に、`HEAD`(`ref: refs/heads/x` か、40 文字のコミット)、`gitdir`(作業ツリーの `.git` の絶対パス)、`commondir`(`../..`)がある | 同上 |
| 元の `.git/HEAD` は、メインの作業ツリーの HEAD | 同上 |
| git の読み取りコマンドは、作業ツリーのフォルダーで、そのまま動く(`cat-file`、`diff`、`for-each-ref`、`symbolic-ref`) | ユニットテスト(`git-adapter`)に、作業ツリーのケースを足して確かめる |
| 元のリポジトリが見えないと、git は `fatal: not a git repository` | 元を退避して確かめる |
| `git worktree` は、`check:read-only` の規則(書き込み系の一覧)に入っている | `eslint.readonly.config.js` |

## 適合の確かめ方

公式 SDK(`@modelcontextprotocol/sdk`)のクライアントで、サーバーを起動して、`initialize`、`tools/list`、`tools/call`、`resources/read`
を通す。
SDK のスキーマ(`ListToolsResultSchema`、`CallToolResultSchema`、`ReadResourceResultSchema`)で、応答の形を確かめる。`_meta.ui` は、
SDK が知らないキーなので、別に確かめる。
