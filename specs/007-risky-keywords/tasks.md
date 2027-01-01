# Tasks: 注意キーワード

**Input**: [spec.md](spec.md)、[plan.md](plan.md)、[data-model.md](data-model.md)、
[contracts/api.md](contracts/api.md)

テストを先に書き、失敗(赤)を確かめてから実装する。`[P]` は、別のファイルで、並べて進められる。
設計の PR(#14)の内容(API の契約)に、実装を合わせる。

## Phase 1: 準備

- [x] T001 [P] `test/fixtures/change-tree.ts`: `feature/keywords`(`subprocess` の増減、`eval` の追加、4 つ以上の当たり、削除、追加、対象外の言語、鍵のファイル)と、
  `feature/nokeywords`(当たりなし)を足す。既存のテスト(ブランチの一覧)を直す

## Phase 2: 土台(core)

- [x] T010 [P] 赤: `test/unit/keyword-catalog.test.ts`(名前が重ならない、分類の並びと一覧の並びが同じ、言語ごとの当たる書き方が、`g` フラグ付き、空に当たらない、
  全キーワードについて、当たる例と、当たらない例)
- [x] T011 `src/core/keyword-catalog.ts` を実装し、緑にする
- [x] T012 [P] 赤: `test/unit/keywords.test.ts`、`test/property/keywords.test.ts`
  (数え方、言語ごと、増減の文字、色、`pickTop` の上限と省略の数、合計、悪意のある入力の速さ)
- [x] T013 `src/core/keywords.ts` を実装し、緑にする
- [x] T014 [P] 赤: `test/unit/keywords-service.test.ts`
  (基準と先頭の数、追加、削除、対象外の言語、秘密のファイル、大きすぎる、読めない、300 の切り、基準なし、未知のブランチ、100 ファイルの速さ、当たった文字が応答に出ない)
- [x] T015 `src/core/keywords-service.ts`、`src/core/map-limit.ts` を実装し、緑にする

## Phase 3: サーバー

- [x] T020 赤: `test/unit/app.test.ts`(`/api/keywords` の形、400、503、500)
- [x] T021 `src/server/app.ts` を直し、緑にする

## Phase 4: 画面

- [x] T030 赤: E2E `test/e2e-web/注意キーワード/keywords.spec.ts`(8 個のシナリオ。名前は id と同じ)
- [x] T031 `src/web/`(バッジ、省略の押しボタン、まとめ、説明、行の並び)と `style.css` を実装する
- [x] T032 E2E を、この機能の spec だけで動かし、緑にする

## Phase 4b: 危険度の順を変える(追加)

- [ ] T050 [P] 赤: `test/unit/keyword-order.test.ts`、`test/property/keyword-order.test.ts`
  (`readOrder`: 壊れた値、知らない分類、重なり、ない分類を足す。`serializeOrder`: 初期の順は null。`moveCategory`: 端、往復。`sortByOrder`: 分類の順、分類の中の順、知らない分類は最後)
- [ ] T051 `src/core/keyword-order.ts` を実装し、緑にする
- [ ] T055 [P] 赤: `test/unit/keyword-settings.test.ts`、`test/property/keyword-settings.test.ts`
  (`validateSettings`: 空、長さ、件数、制御文字、名前の重なり、探す文字の重なり、知らない標準の名前、知らない項目。
  `readSettings`: 壊れた値、合わない項目は捨てる。`buildCatalog`: 並び、外す、足す。
  `countLiteral`: 大文字・小文字、重ならない、正規表現の記号、`ı`、長い入力の速さ)
- [ ] T056 `src/core/keyword-settings.ts`、`src/core/keywords.ts`(一覧を引数に)、`src/core/keywords-service.ts`(編集を受ける)、
  `src/core/keyword-catalog.ts`(`i` フラグ)を実装し、緑にする
- [ ] T057 赤と緑: `test/unit/keywords-app.test.ts`(`POST /api/keywords`: 形、400、415、64 KB、`ref`)、`src/server/app.ts`
- [ ] T052 赤: E2E `test/e2e-web/注意キーワード/keyword-order.spec.ts`、`keyword-settings.spec.ts`
  (順の 5 個と、編集の 8 個のシナリオ。名前は id と同じ)。`test/unit/keyword-text.test.ts`(説明の順位が、渡した順の位置)
- [ ] T053 `src/web/`(`use-keyword-order.ts`、`KeywordOrderEditor.tsx`、`KeywordSummary.tsx`、`KeywordBadges.tsx`、`ChangeTree.tsx`、`keyword-text.ts`、`style.css`)を実装する
- [ ] T054 E2E を、この機能の spec だけで動かし、緑にする

## Phase 5: 仕上げ

- [x] T040 既存の E2E(変更ツリー)が、この機能で変わらないことを確かめる(変更ツリーの spec)
- [x] T041 品質ゲートを、終了コードで確かめる(format:check、lint、check:read-only、typecheck、test:coverage、lint:md、build、test:mutation)
- [x] T042 `/speckit.analyze` を、実装の後にもう一度動かす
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
| FR-014 | T052、T053 |
| FR-018 | T055、T056、T057、T052 |
| FR-019 | T055、T057、T052 |
| FR-020 | T055、T056、T052 |
| FR-021 | T052、T053 |
| FR-022 | T052、T053 |
| FR-015 | T050、T052 |
| FR-016 | T050、T052 |
| FR-017 | T050、T052 |
| SC-001 | T030、T032、T054 |
| SC-002 | T041 |
| SC-003 | T014 |
| SC-004 | T010 |
