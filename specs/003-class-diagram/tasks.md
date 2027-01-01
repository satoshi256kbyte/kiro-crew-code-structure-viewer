# Tasks: クラス図

**Input**: [spec.md](spec.md)、[plan.md](plan.md)、[data-model.md](data-model.md)、[contracts/api.md](contracts/api.md)

テストを先に書き、失敗(赤)を確かめてから実装する。`[P]` は、別のファイルで、並べて進められる。
設計の PR(#7)の内容(API の契約、技術スタック)に、実装を合わせる。

## Phase 1: 準備

- [ ] T001 依存を足す: `web-tree-sitter`、`tree-sitter-python`、`tree-sitter-typescript`(版を固定)。
  `pnpm-workspace.yaml` の `allowBuilds` に、文法のパッケージを `false` で書く。`pnpm-lock.yaml` を更新する
- [ ] T002 [P] `test/fixtures/change-tree.ts`: 基準のコミットに `lib/animals.py`、`lib/legacy.py`、`src/store.ts` を足し、
  `feature/classes`(追加、更新、削除、変更のないクラス、対応していないファイル)を足す。
  既存のテスト(ブランチの一覧など)を直す

## Phase 2: 土台(core)

- [ ] T010 [P] 赤: `test/unit/class-diagram.test.ts` と `test/property/class-diagram.test.ts`
  (状態の決め方、関係の決め方、同名の線、自分自身への線、200 の切り、id の重なり)
- [ ] T011 `src/core/class-diagram.ts` を実装し、緑にする
- [ ] T012 [P] 赤: `test/unit/class-diagram-service.test.ts`(偽の `GitPort` と `ClassParserPort`。FR-001〜003、006、007、010、
  秘密のファイルを読まない、文字でないファイルを読まない、1 MB、30 ファイルの上限、構文の誤り)
- [ ] T013 `GitPort` と `ClassParserPort` の口を足し、`src/core/class-diagram-service.ts` を実装して、緑にする

## Phase 3: アダプター、API、画面

- [ ] T020 赤: `test/unit/class-parser.test.ts`(本物の文法。Python、TypeScript のクラス、継承、利用、メソッド、入れ子、
  デコレーター、構文の誤り、日本語と `$` の名前、拡張子)
- [ ] T021 `src/adapters/class-parser.ts` を実装し、緑にする
- [ ] T022 赤: `test/unit/git-adapter.test.ts` に `readBranchFile`、`readBaseFile`、`findClassFiles`
- [ ] T023 `src/adapters/git.ts` を実装し、緑にする
- [ ] T024 赤: `test/unit/app.test.ts` に `/api/class-diagram`(200、400、503、500)
- [ ] T025 `src/server/app.ts`、`main.ts` を実装し、緑にする。`build` で、`web-tree-sitter` を外に置き、Dockerfile に `node_modules` を持ち込む
- [ ] T026 赤: `test/unit/class-diagram-layout.test.ts`(層、循環、幅)
- [ ] T027 `src/web/class-diagram-layout.ts` を実装し、緑にする
- [ ] T028 赤: E2E `test/e2e-web/クラス図/*.spec.ts`(10 個のシナリオ。名前は id と同じ)
- [ ] T029 `src/web/` に、`ClassDiagram.tsx`(欄、SVG、図の見方)、`ChangeTree.tsx` の変更、`style.css` を実装する
- [ ] T030 E2E を、この機能の spec だけで動かし、緑にする

## Phase 4: 仕上げ

- [ ] T040 品質ゲートを、終了コードで確かめる(format:check、lint、check:read-only、typecheck、test:coverage、lint:md、build、test:mutation)
- [ ] T041 `/speckit.analyze` を、実装の後にもう一度動かす
- [ ] T042 SC-001: 100 ファイルの変更で、アダプターとサービスを通した時間を測る(CHK007)
- [ ] T043 PR を出し、CI を緑にする。SCA(OSV-Scanner)が通ることを確かめる

## 依存

T001 → T020、T021。T002 → T022、T028。T010 → T011 → T012 → T013。T013、T021、T023 → T025 → T029 → T030。T026 → T027 → T029。
T040 は、すべての後。

## 要件との対応

| 要件 | タスク |
| --- | --- |
| FR-001 | T012、T020、T028、T029 |
| FR-002 | T010、T012、T028 |
| FR-003 | T010、T012、T020、T028 |
| FR-004 | T020、T021(言語の定義を足すだけで増やせる) |
| FR-005 | T028、T029 |
| FR-006 | T012、T028 |
| FR-007 | T012、T028 |
| FR-008 | T021、T023(`check:read-only`) |
| FR-009 | T028(`クラス図/記号をそのまま出す`) |
| FR-010 | T012、T022、T024 |
| FR-011 | T023(`check:read-only`) |
| FR-012 | T010 |
| SC-001 | T042 |
| SC-002 | T028、T030 |
| SC-003 | T040 |
| SC-004 | T012、T024 |
