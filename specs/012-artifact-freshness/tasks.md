# Tasks: 成果物の鮮度の案内

テストを先に書き、失敗(赤)を確かめてから実装する。

## Phase 1: 決め方と口

- [x] T001 赤: `test/unit/freshness.test.ts`、`test/property/freshness.test.ts`、`test/unit/freshness-adapters.test.ts`
- [x] T002 `src/core/freshness.ts`、`ports.ts`、`adapters/git.ts`(`lastCommitTime`)、`adapters/work-tree.ts`(`workFileTimes`)

## Phase 2: サービス

- [x] T010 赤: `test/unit/freshness-service.test.ts`(新しい、古い、ファイルがない、コミットが古い、時計のずれ)、`freshness-cdk.test.ts`
- [x] T011 `metrics-service.ts`、`cdk-freshness.ts`、`iac-diagram-service.ts`、`server/app.ts` と 3 つの入口

## Phase 3: 画面

- [x] T020 赤: `test/unit/metric-preferences.test.ts`(いまは気にしない)
- [x] T021 `FreshnessNotice.tsx` など、数字の印、cdk.out の知らせ、例の表示
- [x] T022 `test/fixtures/freshness.ts`、`test/e2e-web/成果物の鮮度の案内/`(10 シナリオ)

## Phase 4: 品質ゲート

- [ ] T030 `format:check`、`lint`、`check:read-only`、`typecheck`、`test:coverage`、`lint:md`、`build`
- [ ] T031 `test:mutation`(75 以上)
- [ ] T032 E2E(この機能、指標、指標の残り、変更ツリー、IaC の構成図)、`docker build`、`app:package` の煙
- [ ] T033 CI がすべて緑。製品の記述の、人の承認
