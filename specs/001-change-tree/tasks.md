# Tasks: 変更ツリー

**Input**: [spec.md](spec.md)、[plan.md](plan.md)、[data-model.md](data-model.md)、[contracts/api.md](contracts/api.md)

テストを先に書き、失敗(赤)を確かめてから実装する。`[P]` は、別のファイルで、並べて進められる。

## Phase 1: 準備

- [x] T001 `package.json` に Preact と Vite を足し、`build`(画面と、サーバーの順)を直す。`tsconfig.json` に JSX の設定を足す
- [x] T002 `vite.config.ts`、`src/web/index.html` を置く。`eslint.config.js` と `.prettierignore` を確かめる
- [x] T003 [P] `test/fixtures/change-tree.ts`: 小さなリポジトリを作る(追加・更新・削除、文字でない、`.env`、同じ内容のブランチ)
- [x] T004 `vitest.config.ts` のカバレッジに `src/adapters/**` を足す

## Phase 2: 土台(core)

- [x] T010 [P] 赤: `test/unit/change-tree.test.ts` と `test/property/change-tree.test.ts`(解析、ツリー、秘密の判定、基準ブランチ)
- [x] T011 `src/core/change-tree.ts`、`src/core/ports.ts` を実装し、緑にする
- [x] T012 [P] 赤: `test/unit/change-tree-service.test.ts`(偽の `GitPort`。FR-001、002、009、012、基準なし、ブランチなし)
- [x] T013 `src/core/change-tree-service.ts` を実装し、緑にする
- [x] T014 [P] 赤: `test/unit/config.test.ts` に `TARGET_REPO`、`WEB_ROOT`。`src/core/config.ts` を実装する

## Phase 3: User Story 1 と 2(アダプター、API、画面)

- [x] T020 赤: `test/unit/git-adapter.test.ts`(T003 のリポジトリで、実際の git を読む。`-` で始まる名前、日本語のパスを含む)
- [x] T021 `src/adapters/git.ts` を実装し、緑にする
- [x] T022 赤: `test/unit/app.test.ts` に `/api/change-tree`(200、400、503、500)、画面の配信
- [x] T023 `src/server/app.ts`、`main.ts` を実装し、緑にする
- [x] T024 赤: E2E `test/e2e-web/変更ツリー/*.spec.ts`(7 つのシナリオ。名前は id と同じ)と、起動の手順 `test/e2e-web/start-fixture-server.ts`
- [x] T025 `src/web/` の画面を実装する。`Dockerfile` に画面のビルドと配信を足す
- [x] T026 E2E を、この機能の spec だけで動かし、緑にする

## Phase 4: 仕上げ

- [x] T030 品質ゲートを、終了コードで確かめる(format:check、lint、check:read-only、typecheck、test:coverage、lint:md、build、test:mutation)
- [x] T031 `/speckit.analyze` を、実装の後にもう一度動かす
- [x] T032 SC-001: 1,000 ファイルの変更で、アダプターとサービスを通した時間を測る(CHK007)
- [ ] T033 PR を出し、CI を緑にする

## 依存

T001 → T002。T003 → T020、T024。T010 → T011 → T012 → T013。T021 → T023 → T025 → T026。T030 は、すべての後。

## 要件との対応

| 要件 | タスク |
| --- | --- |
| FR-001、FR-008、FR-009 | T012、T013、T024、T025 |
| FR-002 | T010、T012 |
| FR-003、FR-004 | T010、T020 |
| FR-005 | T010 |
| FR-006、FR-007 | T010、T024 |
| FR-010 | T021、T030(`check:read-only`) |
| FR-011 | T025、T024 |
| FR-012 | T012、T020、T022 |
| SC-001 | T032 |
| SC-002 | T024、T026 |
