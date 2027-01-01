# Tasks: 指標の残り

**Input**: [spec.md](spec.md)、[plan.md](plan.md)、[data-model.md](data-model.md)、
[contracts/api.md](contracts/api.md)

テストを先に書き、失敗(赤)を確かめてから実装する。`[P]` は、別のファイルで、並べて進められる。
設計の PR(#17)の内容(API の契約)に、実装を合わせる。

## Phase 1: 準備

- [x] T001 [P] `test/fixtures/metrics-rest.ts`: 基準(main)に、レポート(`jscpd-report.json`、`ruff.json`、
  `eslint-lint.json`)と、対象のファイルを足す。
  `feature/metrics-rest`(増減のすべて)、`feature/metrics-rest-missing`(レポートを消す)を足す。`test/unit/git-adapter.test.ts`
  のブランチの一覧を直す

## Phase 2: 土台(core)

- [x] T010 [P] 赤: `test/unit/metrics.test.ts`、`test/property/metrics.test.ts`(目安、差、`shouldShowBadge`、TODO の灰色、
  文字の形)
- [x] T011 `src/core/metrics.ts` を直し、緑にする
- [x] T012 [P] 赤: `test/unit/metric-reports.test.ts`、`test/property/metric-reports.test.ts`(jscpd、ruff、ESLint
  のリント。壊れた形、空、`complexity` を数えない)
- [x] T013 `src/core/metric-reports.ts`、`src/core/metric-catalog.ts` を直し、緑にする
- [x] T014 [P] 赤: `test/unit/todos.test.ts`、`test/property/todos.test.ts`(数え方、大文字小文字、境、長い入力の速さ)
- [x] T015 `src/core/todos.ts` を実装し、緑にする
- [x] T016 [P] 赤: `test/unit/metrics-service.test.ts`(3 指標の head と base、追加、`unavailable`、ruff の 0、TODO の不明、
  鍵のファイル、100 ファイルの速さ)
- [x] T017 `src/core/metrics-service.ts` を直し、緑にする

## Phase 3: 画面

- [x] T030 赤: E2E `test/e2e-web/指標の残り/metrics-rest.spec.ts`(9 個のシナリオ。名前は id と同じ)
- [x] T031 `src/web/`(文、バッジの条件、表の列、案内)を実装する
- [x] T032 この機能の E2E と、指標、変更ツリー、注意キーワードの E2E を動かし、緑にする

## Phase 3b: 削除したファイルの TODO(追加。人の決定)

- [x] T035 [P] 赤: `test/unit/metrics-service.test.ts`(削除は基準が 1 以上だけ含む、`status`、ほかの指標は null、`unavailable` に影響しない、
  300 の切り)、
  `test/unit/metrics.test.ts`(`shouldShowBadge`、削除の文字)
- [x] T036 `src/core/metrics-service.ts`、`src/core/metrics.ts` を直し、緑にする
- [x] T037 赤: E2E `指標の残り/削除したファイルのTODO`。`test/fixtures/metrics-rest.ts` に削除を足す
- [x] T038 `src/web/`(削除の行のバッジ、表の行)を実装し、緑にする
- [x] T039 `注意キーワード/説明` の、全体で動かしたときの失敗の原因を直す

## Phase 4: 仕上げ

- [x] T040 `docs/`、`specs/` の Markdown を通す(`lint:md`)
- [x] T041 ゲートを、終了コードで確かめる(`format:check`、`lint`、`check:read-only`、`typecheck`、`test:coverage`、`lint:md`、
  `build`、`test:mutation`)
- [x] T042 `/speckit.analyze` を、実装のあとにもう一度動かし、analysis.md に書く

## 要件とタスクの対応

| 要件 | タスク |
| --- | --- |
| FR-001、FR-005 | T012〜T017 |
| FR-002、FR-003 | T012、T013、T016、T017 |
| FR-004、FR-012 | T014〜T017 |
| FR-006、FR-007 | T010、T011、T030、T031 |
| FR-008〜FR-010 | T030、T031 |
| FR-013 | T035〜T038 |
| FR-011 | T031(Preact の文字)、`check:read-only` |
