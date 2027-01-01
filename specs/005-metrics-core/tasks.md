# Tasks: 指標(カバレッジ、複雑度、結合度)

**Input**: [spec.md](spec.md)、[plan.md](plan.md)、[data-model.md](data-model.md)、
[contracts/api.md](contracts/api.md)

テストを先に書き、失敗(赤)を確かめてから実装する。`[P]` は、別のファイルで、並べて進められる。
設計の PR(#11)の内容(API の契約)に、実装を合わせる。

## Phase 1: 準備

- [ ] T001 [P] `test/fixtures/change-tree.ts`: 基準のコミットに、`lib/calc.py`、`src/calc.ts` と、そのレポート(`coverage.xml`、
  `coverage/lcov.info`、`radon.json`)を足す。
  `feature/metrics`(ファイルの変更、追加、レポートの更新、複数のクラスを使うクラス)を足す。既存のテスト(ブランチの一覧)を直す

## Phase 2: 土台(core)

- [ ] T010 [P] 赤: `test/unit/metrics.test.ts` と `test/property/metrics.test.ts`
  (`levelOf` の境の値、向き、`judge` の順番、差の丸め、数字なし)
- [ ] T011 `src/core/metrics.ts` を実装し、緑にする
- [ ] T012 [P] 赤: `test/unit/metric-reports.test.ts` と `test/property/metric-reports.test.ts`
  (Cobertura、lcov、radon、ESLint、lizard の読み取り。壊れた入力。パスの結びつけ)
- [ ] T013 `src/core/metric-reports.ts`、`src/core/metric-catalog.ts` を実装し、緑にする
- [ ] T014 [P] 赤: `test/unit/metrics-service.test.ts`
  (編集中のブランチの優先、編集中でないブランチ、基準、`unavailable`、`null` の使い分け、削除と対応しない言語、300 の切り、秘密のファイル)
- [ ] T015 `src/core/metrics-service.ts` と `src/core/ports.ts`(`WorkTreePort`)を実装し、緑にする
- [ ] T016 [P] 赤: `test/unit/class-diagram.test.ts`、`test/property/class-diagram.test.ts`(`coupling`: 重ならない、
  継承と利用、自分自身、省いたクラスへの線、外部は `null`)
- [ ] T017 `src/core/class-diagram.ts` を直し、緑にする
- [ ] T018 [P] 赤と緑: `test/unit/metric-preferences.test.ts`、`src/core/metric-preferences.ts`(読み取り、壊れた値、追加、削除、キー)

## Phase 3: アダプター、サーバー

- [ ] T020 赤: `test/unit/work-tree.test.ts`(読める、ない、大きすぎる、ディレクトリ、外を指すシンボリックリンク、`..`)
- [ ] T021 `src/adapters/work-tree.ts` を実装し、緑にする
- [ ] T022 赤: `test/unit/app.test.ts`(`/api/metrics` の形、エラー、`coupling`)、`test/unit/main.test.ts`
- [ ] T023 `src/server/app.ts`、`main.ts` を直し、緑にする

## Phase 4: 画面

- [ ] T030 赤: E2E `test/e2e-web/指標/*.spec.ts`(9 個のシナリオ。名前は id と同じ)
- [ ] T031 `src/web/`(バッジ、表、案内、説明の部品、箱の結合度、行の並び)と `style.css` を実装する
- [ ] T032 E2E を、この機能の spec だけで動かし、緑にする

## Phase 5: 仕上げ

- [ ] T040 既存の E2E(変更ツリー、クラス図、メソッドの変更表示、差分の表示)が、この機能で変わらないことを、spec ごとに確かめる(CI に任せる全体は動かさない)
- [ ] T041 品質ゲートを、終了コードで確かめる(format:check、lint、check:read-only、typecheck、test:coverage、lint:md、build、
  test:mutation)
- [ ] T042 `/speckit.analyze` を、実装の後にもう一度動かす
- [ ] T043 PR を出し、CI を緑にする

## 依存

T001 → T030。T010 → T011。T012 → T013 → T014 → T015。T016 → T017。T011、T013 → T015。T015、T021 → T023。
T017、T023 → T031 → T032 → T040。T041 は、すべての後。

## 要件との対応

| 要件 | タスク |
| --- | --- |
| FR-001 | T030、T031 |
| FR-002 | T010、T030 |
| FR-003 | T014、T041(`check:read-only`) |
| FR-004 | T014、T020、T030 |
| FR-005 | T012、T013 |
| FR-006 | T016、T017、T030 |
| FR-007 | T030、T031 |
| FR-008 | T030、T031 |
| FR-009 | T030、T031 |
| FR-010 | T018、T030 |
| FR-011 | T010、T013、T018(足す形のテスト) |
| FR-012 | T014、T030 |
| FR-013 | T012、T020 |
| FR-014 | T030(ファイル名の記号) |
| SC-001 | T030、T032 |
| SC-002 | T041 |
| SC-003 | T014(100 ファイルの速さ) |
| SC-004 | T010、T013 |
