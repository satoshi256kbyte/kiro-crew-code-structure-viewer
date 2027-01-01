# Tasks: 結合度の変化

**Input**: [spec.md](spec.md)、[plan.md](plan.md)、[data-model.md](data-model.md)、[contracts/api.md](contracts/api.md)

テストを先に書き、失敗(赤)を確かめてから実装する。設計の PR(#13)の内容に、実装を合わせる。

## Phase 1: 準備

- [x] T001 `test/fixtures/change-tree.ts`: `feature/coupling` を足す(依存が増えるクラス、減るクラス、同じクラス、追加、名前の変更、削除、変更のないファイルのクラス)。
  既存のテスト(ブランチの一覧)を直す

## Phase 2: core

- [x] T010 赤: `test/unit/class-diagram.test.ts`、`test/property/class-diagram.test.ts`(`baseCouplings`、`baseCoupling` の決め:
  追加、削除、変更のないファイルから足したものは `null`、
  `id` の突き合わせ、`linkEntries` の使い回しで `coupling` が変わらないこと)
- [x] T011 `src/core/class-diagram.ts` を直し、緑にする
- [x] T012 赤: `test/unit/class-diagram-service.test.ts`(基準の集まり、基準の外部のクラス、読めない基準、基準の外部の探索が 30 を超えないこと、100 ファイルで 3 秒以内)
- [x] T013 `src/core/class-diagram-service.ts`、`src/core/ports.ts` を直し、緑にする

## Phase 3: アダプター、サーバー

- [x] T020 赤: `test/unit/git-adapter.test.ts`(`findBaseClassFiles`: 分かれたコミットで探す、当たりなし、ブランチにだけある名前は当たらない、読み取りだけ)
- [x] T021 `src/adapters/git.ts` を実装し、緑にする
- [x] T022 赤と緑: `test/unit/app.test.ts`(`baseCoupling` が返る)

## Phase 4: 画面

- [x] T030 赤: E2E `test/e2e-web/結合度の変化/coupling-change.spec.ts`(6 個のシナリオ。名前は id と同じ)
- [x] T031 `src/web/ClassDiagram.tsx`、`metric-text.ts`、`style.css` を直し、緑にする

## Phase 5: ファイルの表

- [x] T050 赤: `test/unit/metrics.test.ts`(`fileCouplings`: 最大、基準の最大、基準なしは null、削除のクラスの扱い、外部は入れない)、
  E2E `結合度の変化/ファイルの表`(`test/e2e-web/結合度の変化/coupling-change.spec.ts`)
- [x] T051 `src/core/metrics.ts`、`src/web/MetricsPanel.tsx` を直し、緑にする。`指標/ファイルの表` の期待を直す

## Phase 6: 仕上げ

- [x] T040 品質ゲート(format:check、lint、check:read-only、typecheck、test:coverage、lint:md、build、test:mutation)と、E2E(この機能、クラス図、指標)
- [x] T041 `/speckit.analyze` をもう一度。`analysis.md` に結果を足す
- [x] T042 PR(`Depends on #13`)
