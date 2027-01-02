# 開発者向けガイド

開発の決まりは、[constitution](.specify/memory/constitution.md) にあります。先にそちらを読んでください。
使う人向けの説明は、[README](README.md) にあります。

## 開発の準備

| 道具 | 版 | 入れ方 |
| --- | --- | --- |
| Node.js | 26 | mise で入れ、`.tool-versions` で固定する |
| pnpm | `package.json` の `packageManager` | Corepack で起動する |

```bash
corepack pnpm install
```

## よく使うコマンド

| やりたいこと | コマンド |
| --- | --- |
| フォーマットを直す | `corepack pnpm run format` |
| リント | `corepack pnpm run lint` |
| 読み取り専用の検査 | `corepack pnpm run check:read-only` |
| 型検査 | `corepack pnpm run typecheck` |
| ユニットとプロパティベースのテスト | `corepack pnpm run test` |
| カバレッジつきのテスト | `corepack pnpm run test:coverage` |
| ミューテーションテスト | `corepack pnpm run test:mutation` |
| ビルド | `corepack pnpm run build` |
| MCP サーバーの束(`dist/sabun-miru-mcp.mjs`) | `corepack pnpm run build:mcp` |
| Kiro Crew の App のフォルダー(`dist-app/sabun-miru`) | `corepack pnpm run app:package` |
| App の煙の確かめ(Node 20 以上) | `node scripts/smoke-app.mjs dist-app/sabun-miru` |
| 配布物の煙の確かめ(Node 20 以上) | `node scripts/smoke-mcp.mjs dist/sabun-miru-mcp.mjs` |
| E2E テスト(Playwright。ビルドしてから) | `corepack pnpm run test:e2e` |
| Markdown の検査 | `corepack pnpm run lint:md` |

Kiro Crew の E2E(`test/e2e-web/Kiro Crewへの組み込み/`)は、`build:mcp` の束と `app:package` の App のフォルダーを使います。先に両方を作ります。
E2E は、ビルドしたサーバーを起動し、ブラウザから、機能のシナリオを確かめます。対象は、`test/fixtures/` の小さなリポジトリです。
E2E は、アプリを 18080 で待ち受けます。同じマシンで別の作業ツリーの E2E を同時に動かすときは、`RSV_E2E_PORT_BASE` で番号をずらします。

```bash
RSV_E2E_PORT_BASE=28080 corepack pnpm run test:e2e
```

初めて動かすときは、Playwright のブラウザを入れます。

```bash
corepack pnpm exec playwright install chromium
```

配るのは Docker のイメージだけで、どのレジストリにも公開しません。

## 進め方

1. 機能ごとに、Spec Kit の順番で進めます。
   `/speckit.specify`、`/speckit.clarify`、`/speckit.plan`、`/speckit.checklist`、
   `/speckit.tasks`、`/speckit.analyze`、`/speckit.implement`。
2. 作業ブランチを切り、main への PR で取り込みます。main へ直接 push しません。
3. 製品の振る舞いを変えるときは、先に `docs/` の製品の記述を変えます。
   Spec Kit の途中で基本設計書を変えるべき内容が出たら、[AGENTS.md](AGENTS.md) の決まりで、機能と別の設計の PR で直します。
4. テストを先に書き、失敗(赤)を確かめてから実装します。
5. 実装が終わったら、`/speckit.analyze` で仕様と計画を突き合わせます。
6. PR を出す前に、品質ゲートを通します。合否は終了コードで見ます。

## AI エージェントが動かす検査

機械的な検査(整形、lint、型検査、`check:read-only`、ユニットテスト、`build`、markdownlint)は、
速いので、AI エージェントは、回数を気にせず、いつでも動かします。
絞るのは、時間と消費が大きい E2E だけです。

| 検査 | エージェントが動かす範囲 | 全体を動かす所 |
| --- | --- | --- |
| E2E | 変えた機能のシナリオだけ(`playwright test <spec のパス>`) | CI の `e2e` ジョブ |

- 全部の E2E は、エージェントが動かしません。CI に任せます。
- コミットの前には、軽い検査だけが自動で動きます(`.husky/pre-commit`)。設定は `lint-staged.config.mjs` です。

## 文書

| 文書 | 中身 |
| --- | --- |
| [docs/プロダクト概要.md](docs/プロダクト概要.md) | 製品が何か |
| `docs/機能-*.md` | 機能ごとの、何をするか(シナリオ) |
| [docs/](docs/README.md) | 基本設計書。どう作るか |
| `specs/` | 機能ごとの仕様、計画、タスク。Spec Kit が作る |

品質ゲートの一覧は、[docs/品質.md](docs/品質.md) にあります。

## モック

見た目の見本は、`main` に入れず、GitHub のアーティファクトに上げます。手順は、[AGENTS.md](AGENTS.md) の「モック」にあります。

## 守ること

- 対象のリポジトリを書き換えない。git は読み取りのコマンドだけを使う。
- 対象の外のパスを読まない。`.env` や鍵の中身を読まない。
- ソースの中身を、ログやエラーメッセージに書かない。
