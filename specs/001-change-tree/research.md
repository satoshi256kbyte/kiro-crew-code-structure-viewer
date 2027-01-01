# Research: 変更ツリー

## git の読み方

- ブランチの一覧: `git for-each-ref --format=%(refname:short) refs/heads`
- 編集中のブランチ: `git symbolic-ref -q --short HEAD`(HEAD が特定のコミットを指すと、失敗する。その場合は、なしとして扱う)
- 既定のブランチ: `git symbolic-ref -q --short refs/remotes/origin/HEAD`(`origin/main` の形。先頭の `origin/` を外す)
- 差: `git diff --no-ext-diff --no-textconv --no-renames -z --name-status <基準>...<ブランチ>` と、`--numstat` の同じ引数
  (両方の名前は、`refs/heads/` を付けた形)
  - `...` は、分かれたところからの差(GitHub の PR と同じ)
  - `--no-renames` で、名前の変更を、削除と追加にする
  - `--no-ext-diff --no-textconv` で、対象の設定にある外部のコマンドを、動かさない(constitution I)
  - `-z` で、日本語や空白のパスを、そのまま受け取る
  - ブランチ名は、`refs/heads/` を付けて渡す。`-` で始まる名前が、オプションに化けない

## 決めたこと

| 決めること | 決め | 理由 | 捨てた案 |
| --- | --- | --- | --- |
| 行数の数え方 | git の numstat | 自前で数えない | 差分を読んで数える(ソースを読むことになる) |
| 文字でない判定 | numstat の `-` | git の判定に従う | 拡張子の一覧(漏れる) |
| 名前の変更 | 検出しない | 表示が単純 | `-M`(改名の組の表示が要る) |
| ツリーの組み立て | サーバー(core) | ユニットとプロパティで守れる | 画面で組む(テストしづらい) |
| 画面の配信 | Vite の出力を Hono が配る | 1 プロセス(constitution VI) | 別のサーバー |
| 画面のスタイル | CSS ファイル | CSP(`default-src 'self'`)が、インラインのスタイルを止める | CSP をゆるめる |
| `safe.directory` | `-c safe.directory=<対象>` を毎回付ける | 読み取り専用でマウントしたフォルダーの持ち主が違っても読める | 設定を書き換える(書き込み) |
| 基準ブランチなし | 差を出さず、知らせる | 推測で埋めない | 最初のブランチを使う |
| 分かれたところがない(履歴が無関係) | `git-failed` として 500 | まれなので、この機能では扱わない | 全体を追加として出す |
