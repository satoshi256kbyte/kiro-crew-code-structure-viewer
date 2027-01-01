# Tasks: メソッドの変更表示

**Input**: [spec.md](spec.md)、[plan.md](plan.md)、[data-model.md](data-model.md)、[contracts/api.md](contracts/api.md)

テストを先に書き、失敗(赤)を確かめてから実装する。`[P]` は、別のファイルで、並べて進められる。
設計の PR(#9)の内容(API の契約)に、実装を合わせる。

## Phase 1: 準備

- [ ] T001 [P] `test/fixtures/change-tree.ts`: 基準のコミットに `lib/shapes.py`(`Shape`、`Fixed`)、`lib/gone.py`、`src/big.ts`(22 メソッド)、
  `src/labels.ts` を足し、`feature/methods`(メソッドの追加、更新、削除、名前の変更、場所だけの変更、追加と削除のクラス、22 メソッドの後ろを変更)を足す。
  既存のテスト(ブランチの一覧など)を直す

## Phase 2: 土台(core)

- [ ] T010 [P] 赤: `test/unit/class-diagram.test.ts` と `test/property/class-diagram.test.ts`
  (`diffMethods`: 追加、更新、削除、変更なし、名前の変更、同じ名前の同じ番目、並び、20 の切りと残り数、更新でないクラスは印なし、メソッドの外だけの変更)
- [ ] T011 `src/core/ports.ts`(`ParsedMethod`)と `src/core/class-diagram.ts`(`diffMethods`、`Entry.before`、`DiagramClass.methods`)を実装し、緑にする
- [ ] T012 [P] 赤: `test/unit/class-diagram-service.test.ts`(前のクラスが、メソッドの突き合わせに届く。削除のクラスと追加のクラスは、印なし)
- [ ] T013 `src/core/class-diagram-service.ts` を直し、緑にする

## Phase 3: アダプター、画面

- [ ] T020 赤: `test/unit/class-parser.test.ts`(メソッドの名前と digest。Python のデコレーター、TypeScript のオーバーロードとインターフェースのメソッド、
  空白だけの違いで digest が変わる)
- [ ] T021 `src/adapters/class-parser.ts` を実装し、緑にする
- [ ] T022 赤: `test/unit/app.test.ts` に、`methods` が `{ name, status }` で返ること。`test/unit/class-diagram-layout.test.ts` は、形の変更に合わせる
- [ ] T023 `src/web/class-diagram-layout.ts` を直し、緑にする
- [ ] T024 赤: E2E `test/e2e-web/メソッドの変更表示/*.spec.ts`(7 個のシナリオ。名前は id と同じ)
- [ ] T025 `src/web/ClassDiagram.tsx`(印、5 項目目、各印の説明)、`style.css` を実装する
- [ ] T026 E2E を、この機能の spec だけで動かし、緑にする

## Phase 4: 仕上げ

- [ ] T040 既存のクラス図の E2E を、この機能の決まり(箱の中の並び、「図の見方」が 5 項目)に合わせて直し、クラス図の spec も動かす
- [ ] T041 品質ゲートを、終了コードで確かめる(format:check、lint、check:read-only、typecheck、test:coverage、lint:md、build、test:mutation)
- [ ] T042 `/speckit.analyze` を、実装の後にもう一度動かす
- [ ] T043 PR を出し、CI を緑にする

## 依存

T001 → T024。T010 → T011 → T012 → T013。T020 → T021。T011、T021 → T013。T013、T021、T023 → T025 → T026 → T040。T041 は、すべての後。

## 要件との対応

| 要件 | タスク |
| --- | --- |
| FR-001 | T010、T024、T025 |
| FR-002 | T010、T012、T024 |
| FR-003 | T010、T020、T024 |
| FR-004 | T010、T020、T024 |
| FR-005 | T010、T012、T024 |
| FR-006 | T010、T024 |
| FR-007 | T024、T025 |
| FR-008 | T024(`メソッドの変更表示/記号をそのまま出す`) |
| FR-009 | T041(`check:read-only`) |
| FR-010 | T020、T022(メソッドの文字が答えに出ない) |
| SC-001 | T024、T026 |
| SC-002 | T041(クラス図の速さのテスト) |
| SC-003 | T041 |
| SC-004 | T022 |
