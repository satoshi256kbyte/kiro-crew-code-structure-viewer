# Tasks: 差分の表示

**Input**: [spec.md](spec.md)、[plan.md](plan.md)、[data-model.md](data-model.md)、[contracts/api.md](contracts/api.md)

テストを先に書き、失敗(赤)を確かめてから実装する。`[P]` は、別のファイルで、並べて進められる。
設計の PR(#5)の内容(API の契約)に、実装を合わせる。

## Phase 1: 準備

- [x] T001 [P] `test/fixtures/change-tree.ts`: `src/long.txt`(30 行。基準のコミット)と、
  `feature/diff`(離れた 2 か所の変更、`<` と `&` を含む新しいファイル)を足す。
  `test/unit/git-adapter.test.ts` のブランチ一覧を直す

## Phase 2: 土台(core)

- [x] T010 [P] 赤: `test/unit/file-diff.test.ts` と `test/property/file-diff.test.ts`
  (差分の解析、まとまり、`\ No newline`、パスの形の検査、5,000 行の切り)
- [x] T011 `src/core/file-diff.ts` を実装し、緑にする
- [x] T012 [P] 赤: `test/unit/file-diff-service.test.ts`(偽の `GitPort`。FR-004、006、008、009、
  行の変更がない、秘密で git を呼ばない)
- [x] T013 `src/core/change-tree-service.ts` からブランチを決める処理を取り出し、
  `src/core/file-diff-service.ts` を実装し、緑にする。`GitPort.fileDiff` を足す

## Phase 3: User Story 1〜3(アダプター、API、画面)

- [x] T020 赤: `test/unit/git-adapter.test.ts` に `fileDiff`(T001 のリポジトリ。追加、削除、`-` で始まる名前、`*` を含む名前、日本語のパス)
- [x] T021 `src/adapters/git.ts` に `fileDiff` を実装し、緑にする(`--literal-pathspecs`)
- [x] T022 赤: `test/unit/app.test.ts` に `/api/file-diff`(200、400 三種、404、503、500)
- [x] T023 `src/server/app.ts` を実装し、緑にする
- [x] T024 赤: E2E `test/e2e-web/差分の表示/*.spec.ts`(9 つのシナリオ。名前は id と同じ)
- [x] T025 `src/web/` に、ファイルを押す動き、`FileDiff.tsx`、出し方の切り替え、`style.css` を実装する
- [x] T026 E2E を、この機能の spec だけで動かし、緑にする

## Phase 4: 仕上げ

- [x] T030 品質ゲートを、終了コードで確かめる(format:check、lint、check:read-only、typecheck、test:coverage、lint:md、build、test:mutation)
- [x] T031 `/speckit.analyze` を、実装の後にもう一度動かす
- [x] T032 SC-001: 5,000 行のファイルで、アダプターとサービスを通した時間を測る(CHK007)
- [ ] T033 PR を出し、CI を緑にする

## 依存

T001 → T020、T024。T010 → T011 → T012 → T013。T013、T021 → T023 → T025 → T026。T030 は、すべての後。

## 要件との対応

| 要件 | タスク |
| --- | --- |
| FR-001、FR-005 | T024、T025 |
| FR-002、FR-003 | T010、T012、T024 |
| FR-004 | T012、T020、T024 |
| FR-006 | T012、T024 |
| FR-007 | T024(`差分の表示/記号をそのまま出す`) |
| FR-008 | T010、T012、T020、T022 |
| FR-009 | T012、T022 |
| FR-010 | T021(`check:read-only`) |
| SC-001 | T032 |
| SC-002 | T024、T026 |
| SC-003 | T030 |
| SC-004 | T012、T022 |
