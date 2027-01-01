# Sabun-miru

Kiro Crew のための、たくさんの Git リポジトリの、ディレクトリ構成、ブランチの差分、クラス図、品質の指標を、1つの画面で見る Web アプリです。
1つの Docker コンテナで動き、ブラウザで見ます。見るだけで、対象のリポジトリは書き換えません。

いまは土台だけです。機能は、Spec Kit の順番で足します。
最初の見た目の見本(モック)は、リポジトリには入れず、GitHub のアーティファクトにあります
([実行](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/actions/runs/53095499735) の `mock-…`)。
開発する人向けの説明は、CONTRIBUTING.md にあります。

## Kiro Crew で使う(Docker なし)

Kiro Crew の「MCP Servers → Add your own」に、次の 1 項目を貼ります。Docker も、ビルドも要りません
(Node.js 20 以上と git が要ります)。チャットで頼むと、Sabun-miru の画面が、チャットの中か右パネルに出ます。

```json
{
  "mcpServers": {
    "sabun-miru": {
      "command": "npx",
      "args": [
        "-y",
        "https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/releases/download/v0.1.0/satoshi256kbyte-sabun-miru-mcp-0.1.0.tgz"
      ]
    }
  }
}
```

Share のスイッチ、右パネルの設定、リリースの作り方は、[docs/Kiro-Crewへの登録.md](docs/Kiro-Crewへの登録.md) にあります。
作業ツリー(git worktree)のフォルダーも開けます。

## 起動(Docker。単体の画面)

```bash
docker build -t kiro-crew-code-structure-viewer .
docker run -d --name kiro-crew-code-structure-viewer \
  -p 127.0.0.1:8080:8080 \
  -v /path/to/repos:/repos:ro \
  kiro-crew-code-structure-viewer
```

ブラウザで `http://127.0.0.1:8080/` を開きます。

- 対象のフォルダーは、読み取り専用(`:ro`)で渡します。
- `-p 127.0.0.1:8080:8080` のように、ホストの 127.0.0.1 だけに公開します。画面にログインはないためです。
- 作業ツリー(git worktree)を見るときは、作業ツリーと、元のリポジトリの両方を含むフォルダーを、**ホストと同じパス**で渡します。
  作業ツリーの `.git` は、元のリポジトリの絶対パスを指すためです。渡していないときは、画面が、見えないことと直し方を出します。

  ```bash
  docker run -d --name kiro-crew-code-structure-viewer \
    -p 127.0.0.1:8080:8080 \
    -v /home/u/work:/home/u/work:ro \
    -e TARGET_REPO=/home/u/work/my-worktree \
    kiro-crew-code-structure-viewer
  ```
