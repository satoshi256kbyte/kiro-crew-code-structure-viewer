# Implementation Plan: Kiro Crew への組み込み

**Branch**: `feat/009-kiro-crew-embed` | **Date**: 2027-01-01 | **Spec**: [spec.md](spec.md)

**Input**: [spec.md](spec.md)、[docs/機能-Kiro Crewへの組み込み.md](../../docs/機能-Kiro%20Crewへの組み込み.md)、
[research.md](research.md)

## Summary

stdio の MCP サーバー `sabun-miru-mcp`(`dist/mcp.mjs`)を足す。ツール `open_sabun_miru` が、`ui://sabun-miru/app`(画面の HTML 1
枚)を指して、
開く対象を `structuredContent` で返す。画面は、`ui/initialize` のあと、API の呼び出しを、`postMessage` で、画面専用のツール `sabun_miru_api` に変える。
サーバーは、その呼び出しを、既存の `createApp`(Hono)の `fetch` に、待ち受けなしで渡す。単体の画面(Docker、HTTP)と、既存の API は、変えない。
作業ツリーは、`.git` と、元の `.git/worktrees/*` を、ファイルとして読み、編集中のブランチ、一覧、指標の読み先を決める。
新しい実行時の依存はない。Kiro Crew の道は、Docker を使わない(下の「配布の方法」)。

## Technical Context

**Language/Version**: TypeScript 6、Node.js 26

**Primary Dependencies**: 実行時は変更なし。開発用に `@modelcontextprotocol/sdk`(適合の確かめだけ)。OSV-Scanner(SCA)を通す

**Storage**: なし。枠の中の画面は、`localStorage` が使えない(`null` のオリジン)ので、メモリだけ(閉じると初期に戻る)

**Testing**: Vitest、fast-check、Playwright。作業ツリーのフィクスチャは、`git worktree add` で作る(`test/fixtures/worktrees.ts`)

**Target Platform**: Linux、macOS(POSIX のパス)。Windows のパス(`C:\`)は、今は含めない

**Project Type**: web-service + stdio のサーバー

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

## 配布の方法(Kiro Crew の道が、主。Docker は、任意の単体の道)

利用者の要件: Docker なし。Kiro Crew の「MCP Servers → Add your own」に、`command` と引数の 1 つの項目を足すだけで、すぐ使える。手作業のビルドはしない。
サーバーは、引数なしで起動し、実行中にネットワークを使わず、作業フォルダーを読み、範囲を守り、tree-sitter の wasm を同梱する。

| 案 | 入れる手間 | 供給網のリスク | Node の要件 | 判定 |
| --- | --- | --- | --- | --- |
| (a) npm のパッケージ `npx -y <名前>` | 項目 1 つ。最初の起動で、レジストリから取る(あとはキャッシュ) | 名前の取り合い(typosquat)、アカウントの乗っ取り。来歴(provenance)つきの公開で減らせる | 束が要る版(下の実測) | **目標**。ただし、公開は、外からは戻せないので、この PR では行わない(利用者の操作) |
| (b) `npx github:satoshi256kbyte/…` | 項目 1 つ。ただし、入れるときに、`prepare` でビルドする | 開発用の依存(約 270 MB)を、利用者の環境で入れる。pnpm 専用(`packageManager`)で、npm では、ロックが効かない | ビルドに Node 26(`engines`)。起動まで数分。Kiro Crew の起動の期限に収まらない見込み | 退ける |
| (c) 束 1 ファイル(`sabun-miru-mcp.mjs`)を GitHub Release に付ける。`node <パス>` | ダウンロードを 1 回(手作業)。そのあと、項目 1 つ | GitHub Release のファイルと、チェックサム。ビルドは CI で、再現できる | 同上 | **束そのものは採用**(a) と (c') の中身 |
| (c') 同じ束を、npm のパッケージの形(`.tgz`)にして、Release に付け、`npx -y <Release の URL>` | 項目 1 つ。手作業なし。最初の起動で、URL から取る(リポジトリは公開) | GitHub Release(公開のリポジトリ)。Release を作る人が、利用者(承認が要る) | 同上 | **主**。npm の公開を待たずに、今日から、(a) と同じ項目の形で使える |
| (d) Docker | イメージのビルドと、`docker run` | 基本イメージ | コンテナの中 | 単体の画面(HTTP)の道として残す。Kiro Crew の道には使わない |

- **中身は、(a)(c)(c') で同じ**: CI が、`satoshi256kbyte-sabun-miru-mcp-<版>.tgz`(`bin` は 1 つの `sabun-miru-mcp.mjs`、
  実行時の依存なし)を作る。
  `dist/mcp.mjs` の作り方は、`scripts/build-mcp.mjs`。
- **主の項目**: `{"command":"npx","args":["-y",
  "https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/releases/download/v<版>/sabun-miru-mcp-<版>.
  tgz"]}`。
  npm に公開したあとは、`"args":["-y","@satoshi256kbyte/sabun-miru-mcp"]` に置き換える(範囲つきの名前は、未使用だった。確認は、下の「npm の公開」)。
- **束に入れるもの**: 画面の JS と CSS(HTML に埋め込む)、tree-sitter 本体と、Python、TypeScript、TSX の文法の wasm(埋め込む。約 3.5 MB)。
  wasm は、`Parser.init({ wasmBinary })` と `Language.load(bytes)` で読み、ファイルの場所を探さない。束の大きさは、約 5 MB。
- **Node の最低の版**: 20。束は `--target=node20` で作り、Node 18.20、20.20、22.12、22.24、26 の手元の実行で、握手とツールの呼び出しが通った
  (18 は終わった版なので、約束しない)。CI は 20、22、26 で確かめる。Hono と `@hono/node-server` の `engines`(`>=22.12`)は、HTTP を待ち受けるときの版で、
  束は待ち受けないため、当てはまらない。リポジトリが 26 に固定しているのは、開発の版。束の利用者に、26 は求めない。
  Kiro Crew を動かすマシンの Node の版は、確かめられない(`npx` を使うので、Node と npm が要る。なければ、Node を入れる手間が残る。PR の「確かめていないこと」に書く)。
- **ネットワーク**: 起動のとき(npx が束を取るとき)だけ。サーバーの実行中は、待ち受けも、外への通信も、ない。(c)(ダウンロードして `node <パス>`)なら、取るのも 1 回だけ。
- **作業フォルダー**: 起動したフォルダーと、`roots/list`(Kiro Crew が、セッションの作業フォルダーを伝えるとき)。ただし、`npx` 経由では、起動したフォルダーが、`npx`
  の作業フォルダーと同じか、確かめられない。
- **煙の確かめが、自前のスクリプトである理由**: 一般のテストの道具(Vitest)は、開発の版(Node 26)と開発用の依存で動く。配布物の最低の版(Node 20)と、`npx` で起動した形は、
  依存のない素の Node のスクリプトで、別のプロセスとして確かめる必要がある(constitution V の「自前の検査」の記録。`docs/品質.md`)。
- **CI**: `bundle` ジョブ(既存の `ci` に足す)。束と `.tgz` を作り、`npm pack` の中身を確かめ、`.tgz` を、空のフォルダーに入れて(`npm install
  --ignore-scripts`、ネットワークは npm のレジストリに使わない)、
  Node 20、22、26 で、実際の stdio の握手と `open_sabun_miru` の呼び出しを行い、作業ツリーのフィクスチャを開く。公開はしない。`.tgz` は、アーティファクトに上げる。
- **Release**: `.github/workflows/release.yml`。`v*` のタグの push で、`.tgz` を作って、同じ確かめを通し、GitHub Release に付ける。タグを
  push するのは、利用者(承認が要る)。
  npm への公開は、リポジトリの変数 `NPM_PUBLISH=true` と、`NPM_TOKEN` があるときだけ、`npm publish --provenance --access public`
  で行う(既定では動かない)。
- **npm の公開(利用者の操作)**: 名前は、調べた時点(2027-01-01)で、`sabun-miru-mcp` も `@satoshi256kbyte/sabun-miru-mcp` も、未使用(`npm
  view` が 404)。公開の前に、もう一度確かめる。
  範囲つきの名前は、npm のユーザー名(`satoshi256kbyte`)が、自分のものなら使える。公開は、2 段階認証と、`--provenance`(GitHub Actions の `id-token:
  write`)で行う。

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
