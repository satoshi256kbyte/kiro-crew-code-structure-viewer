# Implementation Plan: Kiro Crew への組み込み

**Branch**: `feat/009-kiro-crew-embed` | **Date**: 2027-01-01 | **Spec**: [spec.md](spec.md)

**Input**: [spec.md](spec.md)、[docs/機能-Kiro Crewへの組み込み.md](../../docs/機能-Kiro%20Crewへの組み込み.md)、
[research.md](research.md)

## Summary

主な形は、Kiro Crew の **App**(`app.json`、右パネルのタブ `contributes.panelTabs`、Node のバックエンド)。利用者は、手元で `pnpm run
app:package` を 1 回動かし、
`kirocrew app install <dist-app/sabun-miru の絶対パス>`、信頼、`kirocrew app enable sabun-miru` で入れる。非公開のまま、App Store にも
npm にも出さない。Docker は要らない。
タブは、チャットの鍵から、チャットの作業フォルダー(作業ツリーのこともある)を知り、そのフォルダーのブランチと基準ブランチを比べる。
バックエンドは、逆プロキシの署名(v2)を確かめてから、既存の API(Hono の `createApp`)を、待ち受けなしで呼ぶ。
作業ツリーは、`.git` と、元の `.git/worktrees/*` を、ファイルとして読み、編集中のブランチ、一覧、指標の読み先を決める。
副の形として、stdio の MCP サーバー(`sabun-miru-mcp`。MCP Apps の `ui://`)も残す。単体の画面(Docker、HTTP)と、既存の API は、変えない。
新しい実行時の依存はない。

## 鍵の確かめ: App は、チャットの作業フォルダーを知れるか

**結論: 知れる。ただし、右パネルのタブに直接は渡されない。タブが、チャットの一覧を読んで知る。**

| 段 | 根拠 |
| --- | --- |
| タブに渡されるのは、チャットの鍵だけ | `useAppInfo().session` は `{ sessionKey }` だけ(App Kit getting-started.md「useAppInfo().session」、ダッシュボードの `/vendor/kirocrew-app-sdk.d.ts` の `interface AppSession { sessionKey: string }`)。作業フォルダー(`cwd`)が渡されるのは、作曲欄の `contributes.sessionControls` だけ(manifest-reference.md「What the control is handed」の `session.cwd`) |
| チャットの一覧に、作業フォルダーがある | `GET /api/chat/slots`(配列)の各行の `project`(Kiro Crew 0.18.0 の `kiro_crew/dashboard/slot_projection.py` の `to_dict`)。1 つのチャットの記録 `GET /api/chat/slots/<鍵>` には、`project` がない(`chat_api/slot_detail.py` の答えの項目)。API の文書は、一覧の行の項目を列挙していないので、ソースで確かめた |
| 要る権限 | `permissions.api: ["/api/chat/slots"]`(App Kit api-reference.md「Host Sessions」の表: `sessions` は `/api/chat/slots` を宣言する)。画面の要求は、持ち主のダッシュボードのログインで送られるので、`deny_app_slot_access`(App のトークンのときだけ効く)は、効かない |
| 確かめていないこと | 本物のダッシュボードで、タブから一覧が読めること。作業ツリーで動くチャットで、`project` が作業ツリーのフォルダーになること(Kiro Crew の `crewmate_worktree_scope.py` は、`project` を作業ツリーに書き換える) |

代わりの道(作業フォルダーが読めないとき。依頼の順): (a) `agentTools` のツール(エージェントが、自分の作業フォルダーを渡す)は、**作らない**(一覧で読めるので、要らない。
次の候補として残す)。(b) タブのフォルダーの欄(チャットごとに、ブラウザに覚える)と、(c) 許す範囲の中のリポジトリの一覧は、**作った**。

## 開く対象の決め方

| 順 | 対象 | 比べるもの |
| --- | --- | --- |
| 1 | タブで選んだフォルダー(フォルダーの欄、作業ツリーの一覧、リポジトリの一覧)。チャットごとに `localStorage` の `rsv.app-target:<鍵>` | そのフォルダーの `HEAD` のブランチ ↔ 基準 |
| 2 | チャットの作業フォルダー(上の鍵の確かめ) | 同上。作業ツリーなら、その作業ツリーのブランチ |
| 3 | なし | フォルダーの欄と、リポジトリの一覧を出す |

- 基準は、`origin/HEAD`、`main`、`master` の順(既存の `resolveBase`)。切り離しは、短いコミットの名前を出し、変更ツリーの初期表示は、基準ブランチ。
- タブは、どこから決めたかと、`作業ツリー wt-x の feat/x ↔ 基準 main` の形の文を、いつも出す。

## App の作り

| 論点 | 採用 | 退けた案(理由) |
| --- | --- | --- |
| 画面 | 入れ物の `div` を 1 つ作る React の部品(ダッシュボードの `window.__kirocrew_modules.react`)。中の Shadow DOM に、既存の Preact の画面を描く | (ii) React と SDK の共通の部品で書き直す(部品を二重に持つ)。(iii) `preact/compat` を React として混ぜる(ダッシュボードの React と、別の React が 1 つの木に混ざる) |
| iframe で出す | 使わない | 右パネルのタブは iframe ではない(manifest-reference.md「contributes.panelTabs」: 「never an iframe」)。`ui.frameSources` は `https://` とホスト名だけで、`localhost` と IP は断られる。`backend.webOrigin` は、ダッシュボードが `localhost` のときだけ |
| API の送り先 | 画面は `/apps/sabun-miru/api/<道>?repo=<フォルダー>` に `fetch`(ゲートウェイの逆プロキシ。持ち主のログインで認証) | `useAppApi()`(ゲートウェイの API のための口で、App のバックエンドの道ではない) |
| バックエンド | `backend/sabun-miru-app.mjs`(wasm を含む 1 ファイル)。署名(v2)を確かめ、`/health` だけは署名なし | `package.json` を置いて、起動のときに `npm install`(利用者のマシンで依存を取る。App Kit は、`package.json` があり `node_modules` がないと、入れる) |
| 許す範囲 | App のデータのフォルダーの `settings.json`(読むだけ)。なければ `$HOME` | 環境変数(App Kit は、App ごとの環境変数を渡さない) |
| 設定(順、キーワード、「使わない」) | これまでどおり `localStorage` | App のデータに覚える(サーバーに書き込みの口ができる。constitution I、VI) |
| MCP サーバー | 副の形として残す(チャットの中の画面、ほかの MCP クライアント) | 外す(作った、試した部品を捨てる。App を入れない利用者の道がなくなる) |
| 入れ方 | 手元のフォルダーから(`kirocrew app install <絶対パス>`)。`install` は、フォルダーを `~/.kiro/crew/apps/sabun-miru/` に写し、`data/` を作る(手元で確かめた) | git の URL(非公開のリポジトリで、資格情報が要る)。App Store、npm、GitHub Release(公開しない、と利用者が決めた) |

## Technical Context

**Language/Version**: TypeScript 6、Node.js 26

**Primary Dependencies**: 実行時は変更なし。開発用に `@modelcontextprotocol/sdk` 1.32.3(適合の確かめだけ)。OSV-Scanner 2.3.5 で、問題なし

**Storage**: なし。App のタブは、チャットごとの選択を `localStorage` に覚える。MCP の枠の中の画面は、`localStorage` が使えない(`null` のオリジン)ので、メモリだけ

**Testing**: Vitest、fast-check、Playwright。作業ツリーのフィクスチャは、`git worktree add` で作る(`test/fixtures/worktrees.ts`)

**Target Platform**: Linux、macOS(POSIX のパス)。Windows のパス(`C:\`)は、今は含めない

**Project Type**: web-service + Kiro Crew の App + stdio のサーバー

**Performance Goals**: `open_sabun_miru` は 1 秒以内(ファイルの読み取りだけ)。画面の API は、既存と同じ

**Constraints**: 読み取り専用、待ち受けなし、標準出力はプロトコルだけ、HTML に外部の読み込みなし

## 案の比較

### 画面を、枠へ届ける方法

| 案 | 判定 | 理由 |
| --- | --- | --- |
| (a) 画面を `ui://` の HTML にし、API を `tools/call` で橋渡しする | **採用** | 枠の CSP と `null` のオリジンの中で動く唯一の形。待ち受けが要らず、ネットワークを開かない。`fetch` の差し替えだけで、画面の部品を変えない |
| (b) 127.0.0.1 の HTTP サーバーを、MCP サーバーが起動し、iframe で出す | 退ける | `frameDomains` は `https://` のみで、`http://127.0.0.1` は CSP に入らない。入っても、`null` のオリジンの枠から `fetch` は、CORS で通らない。待ち受けが増え、止め忘れの面も増える |
| (c) `ui/open-link` で、127.0.0.1 のページを、ブラウザで開く | 退ける | リンクは `https://` だけ。チャットの中の画面ではない |
| (d) 画面を、描いた静的な HTML(スナップショット)で返す | 退ける | ブランチ、差分の操作ができない。値打ちは、操作にある |
| (e) Preview タブで、単体の画面を開く | 代わりの方法として文書に残す | 設定(`browser_local_origins`)が要り、開く対象が、Docker に渡した 1 つに決まる。作業フォルダーに追従しない |

### MCP の実装

| 案 | 判定 | 理由 |
| --- | --- | --- |
| 自前の JSON-RPC(stdio)。6 つのメッセージ | **採用** | 実行時の依存なし。攻撃の面と SCA の対象を増やさない。`src/mcp/` に 200 行ほど |
| 公式 SDK(`@modelcontextprotocol/sdk`)を実行時に使う | 退ける | HTTP サーバー、OAuth、スキーマ検証の依存を連れてくる(使わない)。アプリの束が大きくなる |
| 公式 SDK を、テストの、適合の確かめだけに使う | **採用** | 開発用の依存。実装が標準のクライアントと話せることを、自前のテストより確かな形で確かめられる |
| 画面側に `@modelcontextprotocol/ext-apps` の `App` | 退ける | 依存が増える。要る呼び出しは、`ui/initialize` と `tools/call` だけ(50 行) |

### 画面の HTML を作る方法

| 案 | 判定 | 理由 |
| --- | --- | --- |
| `esbuild` で、画面の入口(`src/web/embed.tsx`)を、1 つの JS と CSS にまとめ、サーバーが HTML に埋め込む | **採用** | 既存の道具(`esbuild`)。Vite の複数ページは、共通の部品を別ファイルに切るので、1 枚にならない |
| Vite の単一ファイルの plugin | 退ける | 依存が増える |
| ビルドの時に HTML ファイルを書き出す | 退ける | ファイルを書く手順が増える。起動時にメモリで組み立てれば足りる(書き込みの検査の対象は `src/` だけだが、書かない形にそろえる) |

### 画面の呼び出しの差し替え

| 案 | 判定 | 理由 |
| --- | --- | --- |
| `fetch` のかわりに、`apiFetch`(`src/web/api-fetch.ts`)を使う。枠の中では、`postMessage` で橋渡しする | **採用** | 4 か所の `fetch(` を置き換えるだけ。`Response` を返すので、読む側は変わらない |
| `window.fetch` を、枠の中で、上書きする | 退ける | 暗黙で、型が効かない。読む側から、どこへ行くか分からない |
| 画面ごとに、API のクライアントを作り直す | 退ける | 範囲が大きい(YAGNI) |

## 副の形(MCP サーバー)の配布

`pnpm run build:mcp` の `dist/sabun-miru-mcp.mjs`(wasm を含む 1 ファイル)を、`node <パス>` で起動する。公開しない(npm、Release を使わない)。
Node の最低の版は 20(`--target=node20`)。CI の `bundle` が、Node 20、22、26 で、実際の stdio の握手とツールの呼び出しを確かめる。

- 煙の確かめが、自前のスクリプト(`scripts/smoke-app.mjs`、`scripts/smoke-mcp.mjs`)である理由: 一般のテストの道具(Vitest)は、開発の版(Node
  26)と開発用の依存で動く。
  配布物を、最低の版(Node 20)で、実際の起動の形(ゲートウェイと同じ環境変数、標準入出力)で、別のプロセスとして確かめる必要がある(constitution V の「自前の検査」の記録。`docs/品質.md`)。
- `app.json` は、手元で、Kiro Crew の検査(`kiro_crew.apps.manifest.AppManifest.validate`)と、空のデータの場所への `kirocrew app
  install` を通した
  (`KIROCREW_HOME=<一時>`)。CI には Kiro Crew がないので、CI は `smoke-app.mjs` の形の確かめだけ。

## 作業ツリーの決め方

| 論点 | 採用 | 退けた案(理由) |
| --- | --- | --- |
| 作業ツリーの読み方 | `.git` ファイルと `.git/worktrees/*` を読む(`src/adapters/repo-layout.ts`) | `git worktree list --porcelain`(`check:read-only` が `worktree` を止めている。規則はゆるめない。`["work"+"tree"]` のような迂回も、同じ行為なので使わない) |
| 編集中のブランチ | 作業ツリーの `HEAD`。git は、作業ツリーのフォルダーで、そのまま正しい(既存の `currentBranch`) | 元のリポジトリの `HEAD` を使う(別のブランチになる) |
| 切り離しの表示 | `current.detached` に短いコミットの名前。画面が断りを出す | API の `/api/change-tree` に足す(既存の契約を変える。一覧の API で足りる) |
| 範囲の確かめ | 範囲の中か(実パスで比べる)と、`.git` の指す先の指し返し | 範囲の一覧だけ(書き換えられた `.git` が、範囲の中の別リポジトリを指すと、読めてしまう)。指す先を、範囲に入れる(範囲が広がり、元のリポジトリの全部を許してしまう) |
| 指標の読み先 | 選んだブランチが開かれている作業ツリー(範囲の中)。なければ、開いたフォルダー(`editing` が偽で、コミットのレポートだけ) | 開いたフォルダーだけ(別の作業ツリーで開いているブランチの、未コミットのレポートを見逃す)。元のリポジトリのフォルダーを優先(チャットの作業ツリーを無視する) |
| 読み先の切り替えの実装 | 呼び出しごとに、ブランチが開かれているフォルダーの `createApp` に渡す(`src/mcp/sessions.ts`) | `metrics-service` に、作業ツリーの分岐を足す(既存の 005 の決まりと契約に手を入れる) |
| 一覧の作り方 | 範囲の中の、元のリポジトリごとにまとめる。開いたリポジトリのグループに加え、範囲のフォルダーの直下を見て、ほかのリポジトリのグループも作る(最大 50) | 開いたリポジトリだけ(依頼の「リポジトリの一覧」に足りない) |
| Docker | ホストと同じパスで、両方を渡す。見えなければ `pointer-not-visible` を、画面で説明する | コンテナの中の `.git` ファイルを書き換える(書き込み。できない) |

## 決めたこと(その他)

- 枠の中の画面は、`localStorage` が使えないので、メモリの代わりの入れ物を、画面の入口で差す(`src/web/embed.tsx`)。枠の外の画面は、変えない。
- 画面の入口に渡す対象(フォルダー、ブランチ)は、`ui/notifications/tool-result` の `structuredContent`。来ないときは、5 秒後に、開き直す案内を出す。
- `open_sabun_miru` の失敗も、`_meta.ui.resourceUri` の付いた結果として返す。Kiro Crew は、定義から、画面を描くので、理由の説明が、画面に出る。
- 結果の文字(`content[0].text`)は、画面を使えないクライアントのために、日本語で、対象の名前とブランチを書く。
- `tools/call` の 1 回あたりの応答は、5 MB まで(超えたら `status: 413`)。

## Constitution Check

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I 読み取り専用 | 合格 | 新しい外部コマンドなし。作業ツリーは、ファイルの読み取り(`readFile`、`readdir`、`realpath`、`stat`)。`check:read-only` は、変えない。MCP も、待ち受けなし |
| II 中身と秘密 | 合格 | 範囲の確かめと、指し返しの確かめ。エラーにソースの中身とパスの詳細を書かない。画面は `textContent`(Preact)。外部のリンクは `https://` だけ(`ui/open-link` は使わない) |
| III 指標 | 対象外(変更なし) | 読む場所が変わるだけ |
| IV テスト | 合格 | 範囲、指し返し、作業ツリーの読み、プロトコルは、ユニットとプロパティ。シナリオごとの E2E(枠の中、作業ツリーのフィクスチャ) |
| V 品質ゲート | 合格 | 全ゲート。新しい開発用の依存は OSV-Scanner を通す |
| VI シンプル | 合格 | 1 つのコンテナ(単体)に加え、stdio の入口を 1 つ足すだけ。待ち受けも、控えも、保存もない。Kiro Crew 本体に依存しない(標準のプロトコルだけ) |

設計後の再確認: 合格(変更なし)。

## Design Feedback

| Target | Section | Change | Design PR | Status |
| --- | --- | --- | --- | --- |
| `docs/API.md` | `GET /api/worktrees`、「作業ツリーの決まり」、「MCP サーバー」、「決めたこと」 | 一覧の API、作業ツリーの決まり、ツールとリソースの契約 | [#20](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/pull/20) | Open |
| `docs/設定.md` | 環境変数、「MCP サーバー」、「Docker で作業ツリーを見る」 | `SABUN_MIRU_ALLOWED_ROOTS`、`SABUN_MIRU_DEFAULT_REPO`、範囲の決まり、渡し方 | [#20](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/pull/20) | Open |
| `docs/技術スタック.md` | 「MCP サーバー」 | 自前の実装と、退けた案 | [#20](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/pull/20) | Open |
| `docs/Kiro-Crewへの登録.md`、`docs/README.md` | 新規 | 登録の手順、Preview タブの代わりの方法 | [#20](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/pull/20) | Open |
| 製品の記述 | `docs/機能-Kiro Crewへの組み込み.md`(新規) | この機能の PR で出す。人の承認が要る | None(この PR) | 承認待ち |
| `docs/品質.md` | None | 変更なし(しきい値は同じ。`src/mcp/**` を、カバレッジの対象に足す設定だけ。下の「品質の設定」) | None | None |

## 品質の設定

`vitest.config.ts` の `coverage.include` に `src/mcp/**` を足し、`src/core/**` と同じしきい値にする(`src/mcp/index.ts`(入口)は除く)。
`stryker.config.json` の `mutate` に、`src/core/**` に加えて `src/mcp/**`(入口を除く)を足す。
しきい値の数字は、変えない。

## Project Structure

### Documentation (this feature)

```text
specs/009-kiro-crew-embed/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/api.md
├── checklists/
├── analysis.md
└── tasks.md
```

### Source Code (repository root)

```text
src/
├── core/repo-layout.ts       # 型、`.git` と HEAD の読み取り文字の解析、範囲の確かめ(純粋)
├── core/repo-resolver.ts     # 開く場所を決める(ポート経由で読む)
├── core/worktrees.ts         # 一覧の作り方、ブランチが開かれている作業ツリー
├── adapters/repo-layout.ts   # RepoLayoutPort の実装(fs の読み取りだけ)
├── mcp/{server,rpc,tools,sessions,embed-html,index}.ts
├── server/app.ts             # GET /api/worktrees、問題があるときの 503
├── server/main.ts            # 問題の検出
└── web/{api-fetch,embed,WorktreePicker}.tsx ほか
test/
├── fixtures/worktrees.ts     # git worktree add で作る
├── unit/ property/           # 解析、範囲、一覧、プロトコル、橋渡し
└── e2e-web/Kiro Crewへの組み込み/   # 枠の中の E2E
```

**Structure Decision**: 001〜008 の分け方(`core` は純粋、`adapters` は外との口、`web` は画面)に沿い、`src/mcp/` を入口として足す。

## Complexity Tracking

違反なし。

## 008(指標の残り)との関係

008(PR #17、#19)は、指標の API(`metrics-service`、`metric-catalog`)と画面(`MetricsPanel`)に触れる。この機能は、それらを変えない。
`ChangeTree.tsx` には、`fetch` → `apiFetch` の置き換えと、一覧の部品を足すだけ。008 が先にマージされたら、`main` に追いつかせ(rebase)、衝突は両方を残す形で直す。
