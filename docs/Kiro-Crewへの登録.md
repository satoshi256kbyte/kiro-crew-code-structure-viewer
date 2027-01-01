# Kiro Crew への登録

Sabun-miru を、Kiro Crew の MCP サーバーとして登録し、チャットから開く手順。Kiro Crew 本体は、変えない。
確かめていないこと(Kiro Crew の画面で、実際に出るか)は、PR の本文に書く。

## 前提

- Kiro Crew の MCP Apps(SEP-1865 の `ui` 拡張)に対応した版。command で起動する stdio のサーバーだけが、画面を出せる。
- Node.js 26 と、git が、Kiro Crew を動かすマシンにある。
- このリポジトリを clone して、`pnpm install --frozen-lockfile` と `pnpm run build` を済ませる(`dist/mcp.mjs` ができる)。

## 1. サーバーを足す

**MCP Servers → Add → Add your own** に、次を貼る(`/abs/path` は、clone した場所。`/home/u/work` は、見てよいフォルダー)。

```json
{
  "mcpServers": {
    "sabun-miru": {
      "command": "node",
      "args": ["/abs/path/kiro-crew-code-structure-viewer/dist/mcp.mjs"],
      "env": { "SABUN_MIRU_ALLOWED_ROOTS": "/home/u/work" }
    }
  }
}
```

`SABUN_MIRU_ALLOWED_ROOTS` は、開いてよいフォルダー(`:` 区切り)。チャットの作業フォルダーは、自動で許される([設定.md](設定.md))。
Kiro Crew の作業ツリーが、作業フォルダーの外にあるときは、それも並べる。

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
| 画面に「許す範囲の外」と出る | `SABUN_MIRU_ALLOWED_ROOTS` に、そのフォルダーを足す |
| 画面に「元のリポジトリが見えない」と出る | 作業ツリーの `.git` が指す、元のリポジトリの `.git` を、サーバーが読める場所に置く |
| 画面が空 | ブラウザのコンソールに、CSP のエラーがないか。`pnpm run build` を、済ませたか |
| 右パネルに出ない | 設定をオンにする前に出した画面は、動かない。新しく出す |

## 代わりの方法: Preview タブ

MCP App が使えないときは、HTTP の画面を、右パネルの Preview タブで開く。

1. Docker で、Sabun-miru を、`127.0.0.1` だけに公開して動かす([README](../README.md)、作業ツリーのときは、[設定.md](設定.md))。
2. Kiro Crew の設定 `dashboard.browser_local_origins` に、`127.0.0.1:8080` を足す(Preview タブは、ここにある接続先だけを開く)。
3. Preview タブで `http://127.0.0.1:8080/` を開く。

この方法では、開く対象は、コンテナに渡した 1 つのフォルダーに決まる(`TARGET_REPO`)。
