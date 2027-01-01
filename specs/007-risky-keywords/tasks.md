# Tasks: 注意キーワード

**Input**: [spec.md](spec.md)、[plan.md](plan.md)、[data-model.md](data-model.md)、
[contracts/api.md](contracts/api.md)

テストを先に書き、失敗(赤)を確かめてから実装する。`[P]` は、別のファイルで、並べて進められる。
設計の PR(#14)の内容(API の契約)に、実装を合わせる。

## Phase 1: 準備

- [ ] T001 [P] `test/fixtures/change-tree.ts`: `feature/keywords`(`subprocess` の増減、`eval` の追加、4 つ以上の当たり、削除、追加、対象外の言語、鍵のファイル)と、
  `feature/nokeywords`(当たりなし)を足す。既存のテスト(ブランチの一覧)を直す

## Phase 2: 土台(core)

- [ ] T010 [P] 赤: `test/unit/keyword-catalog.test.ts`(名前が重ならない、分類の並びと一覧の並びが同じ、言語ごとの当たる書き方が、`g` フラグ付き、空に当たらない、
  全キーワードについて、当たる例と、当たらない例)
- [ ] T011 `src/core/keyword-catalog.ts` を実装し、緑にする
- [ ] T012 [P] 赤: `test/unit/keywords.test.ts`、`test/property/keywords.test.ts`
  (数え方、言語ごと、増減の文字、色、`pickTop` の上限と省略の数、合計、悪意のある入力の速さ)
- [ ] T013 `src/core/keywords.ts` を実装し、緑にする
- [ ] T014 [P] 赤: `test/unit/keywords-service.test.ts`
  (基準と先頭の数、追加、削除、対象外の言語、秘密のファイル、大きすぎる、読めない、300 の切り、基準なし、未知のブランチ、100 ファイルの速さ、当たった文字が応答に出ない)
- [ ] T015 `src/core/keywords-service.ts`、`src/core/map-limit.ts` を実装し、緑にする

## Phase 3: サーバー

- [ ] T020 赤: `test/unit/app.test.ts`(`/api/keywords` の形、400、503、500)
- [ ] T021 `src/server/app.ts` を直し、緑にする

## Phase 4: 画面

- [ ] T030 赤: E2E `test/e2e-web/注意キーワード/keywords.spec.ts`(8 個のシナリオ。名前は id と同じ)
- [ ] T031 `src/web/`(バッジ、省略の押しボタン、まとめ、説明、行の並び)と `style.css` を実装する
- [ ] T032 E2E を、この機能の spec だけで動かし、緑にする

## Phase 5: 仕上げ

- [ ] T040 既存の E2E(変更ツリー)が、この機能で変わらないことを確かめる(変更ツリーの spec)
- [ ] T041 品質ゲートを、終了コードで確かめる(format:check、lint、check:read-only、typecheck、test:coverage、lint:md、build、test:mutation)
- [ ] T042 `/speckit.analyze` を、実装の後にもう一度動かす
- [ ] T043 PR を出し、CI を緑にする

## 依存

T001 → T030。T010 → T011。T012 → T013。T011、T013 → T014 → T015。T015 → T021。T021 → T031 → T032 → T040。T041 は、すべての後。

## 要件との対応

| 要件 | タスク |
| --- | --- |
| FR-001 | T030、T031 |
| FR-002 | T012、T030 |
| FR-003 | T014、T030 |
| FR-004 | T010、T012 |
| FR-005 | T012、T030 |
| FR-006 | T014、T030 |
| FR-007 | T030、T031 |
| FR-008 | T014、T041(`check:read-only`) |
| FR-009 | T014、T030 |
| FR-010 | T010、T011 |
| FR-011 | T014 |
| FR-012 | T030(ファイル名の記号) |
| FR-013 | T012、T014 |
| SC-001 | T030、T032 |
| SC-002 | T041 |
| SC-003 | T014 |
| SC-004 | T010 |
