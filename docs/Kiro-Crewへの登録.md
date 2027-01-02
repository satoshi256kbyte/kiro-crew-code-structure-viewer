# Kiro Crew への登録

Sabun-miru を、Kiro Crew の **App** として、手で入れる手順。Docker は要らない。Kiro Crew 本体は、変えない。
リポジトリは非公開なので、App Store にも npm にも出さない。git の URL からの `kirocrew app install` は、資格情報が要るので使わず、手元のフォルダーから入れる。
確かめていないこと(本物のダッシュボードで、タブが出て動くか)は、PR の本文に書く。

## 前提

- Kiro Crew 0.18.0 以上(App Kit の右パネルのタブ `contributes.panelTabs` を使う)。ゲートウェイが動いていること。
- Kiro Crew を動かすマシンに、git と Node.js 20 以上(App のバックエンドを動かす。Kiro Crew は、nvm、`PATH`、Homebrew などから `node` を探す)。
- App を作るマシン(同じマシンでよい)に、Node.js 26 と pnpm(`package.json` の `packageManager` の版)。ビルドは、ここで 1 回だけ。

## 1. App のフォルダーを作る(1 回だけ)

```bash
git clone git@github.com:satoshi256kbyte/kiro-crew-code-structure-viewer.git
cd kiro-crew-code-structure-viewer
pnpm install --frozen-lockfile
pnpm run app:package
```

`dist-app/sabun-miru/` に、次の 4 つだけができる。これが、App のフォルダー(`kirocrew app install` は、このフォルダーを、Kiro Crew のデータの場所へ写す)。

| ファイル | 中身 |
| --- | --- |
| `app.json` | App の定め |
| `ui/index.mjs` | 画面(右パネルのタブと、App のページ) |
| `backend/sabun-miru-app.mjs` | バックエンド(解析の wasm を含む 1 ファイル。実行時の依存はない) |
| `README.md` | 説明 |

`package.json` と `node_modules` は、入れない(入れると、Kiro Crew が、起動のときに `npm install` を動かす)。
ビルドをしたくないときは、CI の `bundle` ジョブが残す、アーティファクト `sabun-miru-app`(同じ 4 ファイル)を、ダウンロードして展開してもよい。

## 2. 入れる

```bash
kirocrew app install "$PWD/dist-app/sabun-miru"
```

`✅ installed sabun-miru v<版>` と出る。写し先は `~/.kiro/crew/apps/sabun-miru/` で、`data/` が、App のデータのフォルダーになる。

## 3. 信頼して、有効にする

Kiro Crew は、外から入れた App を、信頼するまで動かさない。次のどちらかで、信頼する。

- ダッシュボードの **Settings → Security → Third-party apps** で、`sabun-miru` を信頼する(`agent.apps_trusted` に入る)。
- または、ダッシュボードの **Apps → Library** で、`sabun-miru` の **Enable** を押し、出てくる確認で信頼する。

信頼したあと(Library の Enable でもよい):

```bash
kirocrew app enable sabun-miru
```

`blocked by execution policy` と出たら、まだ信頼していない。上の操作をしてから、もう一度。

有効にすると、App の権限の確認が、App の詳しいページ(`/apps/detail/sabun-miru`)に出ることがある。
Sabun-miru が求める権限は、`/api/chat/slots` の 1 つ(チャットの作業フォルダーを読むため)。
この権限は、チャットの記録を読むことと、チャットの一覧に手を加える口(作る、消す、承認)を、まとめて含む。Sabun-miru が使うのは、チャットの一覧を読み、そのチャットの `project`(作業フォルダー)を取ることだけ。

## 4. 開いてよいフォルダーを決める(任意)

何もしなければ、ホームのフォルダー(`$HOME`)の中を開ける。狭めるときは、次のファイルを作る([設定.md](設定.md)「App の設定」)。

```bash
mkdir -p ~/.kiro/crew/apps/sabun-miru/data
printf '%s\n' '{"allowedRoots": ["/home/you/work"]}' > ~/.kiro/crew/apps/sabun-miru/data/settings.json
```

書き換えは、入れ直さなくても、次の読み込みから効く。

## 5. 使う

1. チャットを開き、右パネルの **+** から **Sabun-miru** のタブを開く。
2. タブは、そのチャットの作業フォルダー(作業ツリーのこともある)を開き、そのフォルダーで開いているブランチと、基準ブランチ(`main` など)との差を出す。
   タブの上に、どこから決めたか(「このチャットの作業フォルダー」)と、何と何を比べているか(例: `作業ツリー wt-x の feat/x ↔ 基準 main`)が出る。
3. 別のフォルダーを見るときは、「別のフォルダーを開く」で絶対パスを入れるか、作業ツリーの一覧から選ぶ。選んだフォルダーは、そのチャットのタブで覚える。
   「このチャットの作業フォルダーに戻す」で、戻る。
4. サイドバーの **Sabun-miru**(App のページ)は、チャットに結びつかないので、フォルダーを選んで使う。

## 更新する

```bash
cd kiro-crew-code-structure-viewer
git pull
pnpm install --frozen-lockfile
pnpm run app:package
kirocrew app update sabun-miru --source "$PWD/dist-app/sabun-miru"
```

`update` は、動いているゲートウェイが、App を止め、ファイルを入れ替え、データと有効の状態を保ったまま、また動かす。
新しい版が、新しい権限を求めるときは、確認が出る。ゲートウェイが動いていないときは、何も変えない。
その代わりに、入れ直してもよい(`kirocrew app uninstall sabun-miru` のあとに、2 と 3)。

## 外す

```bash
kirocrew app uninstall sabun-miru
```

App のデータのフォルダー(`settings.json`)は残る。データも消すときは `--purge-data`(戻せない)。
ブラウザに覚えた選択(`rsv.app-target:…`)は、ブラウザに残る(害はない)。

## うまく動かないとき

| 症状 | 確かめること |
| --- | --- |
| `kirocrew app enable` が `blocked by execution policy` | 3 の信頼をしていない |
| タブに「読み込めませんでした」 | `kirocrew app list` で `enabled` か。ゲートウェイの記録(`gateway.log`)に、`sabun-miru` のバックエンドが起動した記録があるか。Node が見つかるか |
| タブに「範囲の外です」 | `settings.json` の `allowedRoots` に、そのフォルダーを足す |
| タブに「作業フォルダーがわかりません」 | 権限(`/api/chat/slots`)が、App の詳しいページで、承認を待っていないか。チャットにプロジェクトのフォルダーがないと、わからない。フォルダーを入れるか、一覧から選ぶ |
| タブに「元のリポジトリが、見えません」 | 作業ツリーの `.git` が指す、元のリポジトリの `.git` が、消えたか、動いた |

## 副の形: MCP サーバー(チャットの中の画面)

App とは別に、標準入出力の MCP サーバー(`pnpm run build:mcp` の `dist/sabun-miru-mcp.mjs`)も使える。
MCP Apps の形で、チャットの中か、右パネルの「MCP App」のタブに、画面を出す([API.md](API.md)「MCP サーバー」)。App を入れたときは、要らない。

1. **MCP Servers → Add → Add your own** に、次を貼る(`/abs/path` は、clone した場所)。

   ```json
   {
     "mcpServers": {
       "sabun-miru": {
         "command": "node",
         "args": ["/abs/path/kiro-crew-code-structure-viewer/dist/sabun-miru-mcp.mjs"],
         "env": { "SABUN_MIRU_ALLOWED_ROOTS": "/home/you/work" }
       }
     }
   }
   ```

2. **MCP Servers → Sharing** で、`sabun-miru` の **Share** をオンにし、起動の内容を承認する。
3. 右パネルに出すときは、**Settings → Chat → Side panel → MCP Apps in Side Panel**(`dashboard.mcp_app_panel`)をオンにする。

## 代わりの方法: Preview タブ(Docker)

Docker で動かす単体の画面を、右パネルの Preview タブで開く。

1. Docker で、Sabun-miru を、`127.0.0.1` だけに公開して動かす([README](../README.md)、作業ツリーのときは、[設定.md](設定.md))。
2. Kiro Crew の設定 `dashboard.browser_local_origins` に、`127.0.0.1:8080` を足す(Preview タブは、ここにある接続先だけを開く)。
3. Preview タブで `http://127.0.0.1:8080/` を開く。
