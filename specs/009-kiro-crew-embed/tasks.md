# Tasks: Kiro Crew への組み込み

**Input**: [spec.md](spec.md)、[plan.md](plan.md)、[data-model.md](data-model.md)、
[contracts/api.md](contracts/api.md)

テストを先に書き、失敗(赤)を確かめてから実装する。`[P]` は、別のファイルで、並べて進められる。設計の PR(#20)の契約に、実装を合わせる。

## Phase 1: 準備

- [x] T001 [P] `test/fixtures/worktrees.ts`: `git worktree add` で、ブランチ、切り離し、別ブランチの作業ツリーを作る。元のリポジトリを退避する関数。書き換えた
  `.git` ファイルを作る関数
- [x] T002 開発用の依存 `@modelcontextprotocol/sdk` を足す。OSV-Scanner(SCA)を通す

## Phase 2: 土台(core、adapters)

- [x] T010 [P] 赤: `test/unit/repo-layout.test.ts`、`test/property/repo-layout.test.ts`(`.git` の 1 行、HEAD の文字、
  範囲の確かめ)
- [x] T011 `src/core/repo-layout.ts` を実装し、緑にする
- [x] T012 [P] 赤: `test/unit/repo-resolver.test.ts`(ふつう、作業ツリー、切り離し、見えない、指し返さない、範囲の外、読んだパスの記録)
- [x] T013 `src/core/repo-resolver.ts`、`src/adapters/repo-layout.ts`、`src/core/worktrees.ts` を実装し、緑にする
- [x] T014 [P] 赤と緑: `test/unit/git-adapter.test.ts` に、作業ツリーのケースを足す
- [x] T015 `src/adapters/class-parser.ts`: wasm の読み込みを、差し替えられる形にする(既存の動きは同じ)

## Phase 3: サーバー

- [x] T020 赤: `test/unit/app.test.ts`(`/api/worktrees`、問題があるときの 503)
- [x] T021 `src/server/app.ts`、`src/server/main.ts` を直し、緑にする

## Phase 4: MCP サーバー

- [x] T030 赤: `test/unit/mcp-server.test.ts`、`test/unit/mcp-tools.test.ts`、
  `test/property/mcp-input.test.ts`(プロトコル、入力の確かめ、橋渡し、作業ツリーの読み先の切り替え)
- [x] T031 `src/mcp/`(rpc、server、tools、sessions、embed-html、index)を実装し、緑にする
- [x] T032 赤と緑: `test/unit/mcp-conformance.test.ts`(公式 SDK のクライアントで、起動した `dist/mcp.mjs` と話す)

## Phase 5: 画面

- [x] T040 赤: E2E `test/e2e-web/Kiro Crewへの組み込み/embed.spec.ts`(14 個のシナリオ。名前は id と同じ)
- [x] T041 `src/web/`(`api-fetch`、`embed.tsx`、`WorktreePicker`、メッセージ)を実装する
- [x] T042 E2E を、この機能だけで動かし、緑にする

## Phase 6: 配布

- [x] T050 `scripts/build-mcp.mjs`、`package.json`(`build`、`pack:mcp`)、`.github/workflows/ci.yml` の `bundle` ジョブ、
  `release.yml`
- [x] T051 束を、Node 20、22、26 で、握手とツールの呼び出しで確かめる(`scripts/smoke-mcp.mjs`)

## Phase 6b: Kiro Crew の App

- [x] T070 [P] 赤と緑: `test/unit/app-target.test.ts`(順、覚えた値、比べているものの文、一覧から作業フォルダー)
- [x] T071 [P] 赤と緑: `test/unit/app-proxy-auth.test.ts`、`test/unit/app-settings.test.ts`、
  `test/unit/app-backend.test.ts`
- [x] T072 `src/core/app-target.ts`、`src/app/`(署名、設定、要求の扱い、起動)
- [x] T073 `src/web/AppRoot.tsx`、`src/web/app-entry.ts`、`src/web/api-fetch.ts`(context にする)
- [x] T074 `app/app.json`、`scripts/build-app.mjs`(`app:package`)、`scripts/smoke-app.mjs`、CI の `bundle`
- [x] T075 E2E `test/e2e-web/Kiro Crewへの組み込み/app.spec.ts`(8 個)
- [x] T076 手元で `AppManifest.validate` と、一時のデータの場所への `kirocrew app install`

## Phase 7: 文書と品質

- [x] T060 docs の残り(README の作業ツリーの Docker、CONTRIBUTING の検査)
- [x] T061 全ゲート(format:check、lint、check:read-only、typecheck、test:coverage、lint:md、build、test:mutation、E2E、
  docker build)
- [x] T062 `/speckit.analyze` をもう一度。analysis.md を更新する
