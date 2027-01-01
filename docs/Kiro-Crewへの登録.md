# Kiro Crew への登録

Sabun-miru を、Kiro Crew の MCP サーバーとして登録し、チャットから開く手順。Kiro Crew 本体は、変えない。
**Docker も、手作業のビルドも要らない**。Kiro Crew の「MCP Servers → Add your own」に、`command` と引数の項目を 1 つ足すだけで使える。
確かめていないこと(Kiro Crew の画面で、実際に出るか)は、PR の本文に書く。

## 前提

- Kiro Crew の MCP Apps(SEP-1865 の `ui` 拡張)に対応した版。command で起動する stdio のサーバーだけが、画面を出せる。
- Kiro Crew を動かすマシンに、Node.js 20 以上(と、それに付く `npx`)と git がある。
- 起動のとき、1 度だけ、パッケージを取る(約 0.7 MB。以後は、`npx` のキャッシュから動く)。サーバーの実行中は、ネットワークを使わない。

## 1. サーバーを足す(主な道)

**MCP Servers → Add → Add your own** に、次を貼る。引数は要らない(サーバーは、引数なしで起動する)。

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

- 上の URL は、GitHub Release(`v0.1.0`)に付いた、パッケージ(束 1 ファイル。画面と、解析の wasm を含み、実行時の依存がない)。
  Release がまだ無いときは、下の「リリースを作る(リポジトリの持ち主の操作)」を先に行う。
- 版を上げるときは、`v0.1.0` と `0.1.0` を、新しい版に置き換える。
- npm に公開したあとは、`"args": ["-y", "@satoshi256kbyte/sabun-miru-mcp"]` に置き換えられる(同じパッケージ)。
- チャットの作業フォルダーと、そのリポジトリの中は、自動で開ける。ほかのフォルダー(作業ツリーが、作業フォルダーの外にあるときなど)も開くときは、
  `"env": { "SABUN_MIRU_ALLOWED_ROOTS": "/home/u/work" }`(`:` 区切りで、複数)を、`args` の下に足す([設定.md](設定.md))。

### 代わりの道: ダウンロードして `node` で動かす

`npx` が使えないときは、Release の `.tgz` をダウンロードして展開し(`tar xzf ….tgz`)、できた `package/sabun-miru-mcp.mjs` を指す。

```json
{
  "mcpServers": {
    "sabun-miru": {
      "command": "node",
      "args": ["/abs/path/package/sabun-miru-mcp.mjs"]
    }
  }
}
```

## 2. 画面を出せる状態にする

1. **MCP Servers → Sharing** で、`sabun-miru` の **Share**(Enable MCP sharing)を、オンにする。
   起動の内容(command、引数、env)を承認する。承認していない launch は、画面が出ず、文字だけが返る。
2. 右パネルに出したいときは、**Settings → Chat → Side panel → MCP Apps in Side Panel**(`dashboard.mcp_app_panel`)をオンにする。
   設定ファイルなら、`"dashboard": { "mcp_app_panel": true }`。オフのときは、チャットの中に出る。
3. 新しいチャットを開く(承認は、新しいチャットから効く)。

## 3. 使う

チャットで「Sabun-miru で、この作業フォルダーの変更を見せて」のように頼む。モデルが `open_sabun_miru` を呼び、画面が出る。
フォルダーを指すときは、絶対パスを伝える。作業ツリーのフォルダーでもよい。

## うまく出ないとき

| 症状 | 確かめること |
| --- | --- |
| 文字だけが返る | Share がオンか。承認したか。`KIROCREW_MCP_APPS` が、オフの値でないか([Kiro Crew の MCP Apps の文書](https://github.com/kirodotdev/KiroCrew/blob/main/docs/mcp-apps.md)) |
| サーバーが起動しない | `node --version` が 20 以上か。`npx` を、Kiro Crew の環境から呼べるか。URL が、リリースの版と合っているか |
| 画面に「範囲の外」と出る | `SABUN_MIRU_ALLOWED_ROOTS` に、そのフォルダーを足す |
| 画面に「元のリポジトリが見えない」と出る | 作業ツリーの `.git` が指す、元のリポジトリの `.git` を、サーバーが読める場所に置く |
| 画面が空 | ブラウザのコンソールに、CSP のエラーがないか |
| 右パネルに出ない | 設定をオンにする前に出した画面は、動かない。新しく出す |
| 作業フォルダーを開かない | Kiro Crew が、作業フォルダーを伝えない版かもしれない。`repoPath` を指すか、`SABUN_MIRU_DEFAULT_REPO` を env に足す |

## リリースを作る(リポジトリの持ち主の操作)

パッケージは、CI(`bundle` ジョブ)が、PR ごとに作って、煙の確かめ(実際の stdio の握手とツールの呼び出し。Node 20、22、26)を通している。
公開は、取り消せない(npm は、公開した版を消せない)ので、自動では行わない。次は、持ち主が行う。

1. **GitHub Release**(主な道に必要): タグ `v0.1.0` を作って、`origin` に送る(`git tag v0.1.0`、続けて、`git push origin v0.1.0`)。
   `release` ワークフローが、`.tgz` を作って、煙の確かめを通し、Release に付ける。
2. **npm への公開**(任意。`npx -y @satoshi256kbyte/sabun-miru-mcp` の短い形が欲しいとき):
   - 名前を確かめる: `npm view @satoshi256kbyte/sabun-miru-mcp`(404 なら未使用。`sabun-miru-mcp`(範囲なし)も、2027-01-01 の時点で未使用だった)。
     範囲つきの名前を使うには、npm のユーザー名か組織が `satoshi256kbyte` であること。
   - npm のアクセストークン(公開の権限、2 段階認証つき)を、リポジトリのシークレット `NPM_TOKEN` に入れ、リポジトリの変数 `NPM_PUBLISH` を `true` にする。
   - 1 の操作(タグ)で、`release` ワークフローが、`npm publish --provenance --access public` で公開する。
     来歴(provenance)は、GitHub Actions の `id-token: write` で付き、npm の画面で、どのコミット、どのワークフローから作られたかを確かめられる。
3. 公開前の確認: Release の `.tgz` の中身は、`package.json`、`README.md`、`sabun-miru-mcp.mjs` の 3 つだけ。

## 代わりの方法: Preview タブ(Docker)

MCP App が使えないときは、Docker で動かす単体の画面を、右パネルの Preview タブで開く。

1. Docker で、Sabun-miru を、`127.0.0.1` だけに公開して動かす([README](../README.md)、作業ツリーのときは、[設定.md](設定.md))。
2. Kiro Crew の設定 `dashboard.browser_local_origins` に、`127.0.0.1:8080` を足す(Preview タブは、ここにある接続先だけを開く)。
3. Preview タブで `http://127.0.0.1:8080/` を開く。

この方法では、開く対象は、コンテナに渡した 1 つのフォルダーに決まる(`TARGET_REPO`)。
