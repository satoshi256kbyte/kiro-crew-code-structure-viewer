# Tasks: IaC の構成図(Terraform)

**Input**: [spec.md](spec.md)、[plan.md](plan.md)、[data-model.md](data-model.md)、[contracts/api.md](contracts/api.md)

テストを先に書き、失敗(赤)を確かめてから実装する。`[P]` は、別のファイルで、並べて進められる。設計の PR(#23)の契約に、実装を合わせる。

## Phase 1: 準備

- [x] T001 `@tree-sitter-grammars/tree-sitter-hcl` 1.2.0 を足す。`allowBuilds: false`。OSV-Scanner(SCA)を通す
- [x] T002 [P] `test/fixtures/iac.ts`: `feature/iac`(広がった権限、開いた通信、削除、追加、モジュール、`count`、`for_each`、`dynamic`、データ、秘密のファイル、JSON、コメントだけの変更)と
  `feature/iac-narrow`(狭まった)

## Phase 2: 土台(core、adapters)

- [x] T010 [P] 赤: `test/unit/hcl-parser.test.ts`(ブロック、値、参照、対応、文字の中の式、ヒアドキュメント、関数、未解決、JSON、壊れた形)
- [x] T011 `src/adapters/tree-sitter-loader.ts`(クラス図と共有)、`src/adapters/hcl-parser.ts`、`src/core/iac-model.ts` を実装し、緑にする
- [x] T012 [P] 赤: `test/unit/iac-resolve.test.ts`(変数、locals、文字の中の式、`jsonencode`、メモ、指している先、IAM のデータ)
- [x] T013 `src/core/iac-resolve.ts`、`src/core/iac-paths.ts` を実装し、緑にする
- [x] T014 [P] 赤: `test/unit/iac-rules.test.ts`(権限、S3、通信、経路、表にない種類)
- [x] T015 `src/core/iac-rules.ts` を実装し、緑にする
- [x] T016 [P] 赤: `test/unit/iac-diagram.test.ts`、`test/property/iac-diagram.test.ts`(状態、変更の中身、伏せる、印、出すリソース、線、200)
- [x] T017 `src/core/iac-diagram.ts` を実装し、緑にする
- [x] T018 [P] 赤: `test/unit/iac-diagram-service.test.ts`、`test/unit/git-adapter.test.ts`、
  `test/unit/iac-app.test.ts`(読む範囲、秘密、上限、3 秒、API)
- [x] T019 `src/core/iac-diagram-service.ts`、`src/adapters/git.ts`(`ls-tree`)、`src/server/app.ts`、MCP の道の一覧を実装し、緑にする

## Phase 3: 画面

- [x] T030 [P] 赤: `test/unit/iac-layout.test.ts`
- [x] T031 `src/web/iac-layout.ts`、`iac-text.ts`、`IacDiagram.tsx`、`DiagramTabs.tsx`、`style.css`、`ChangeTree.tsx`
- [x] T032 赤から緑: `test/e2e-web/IaCの構成図/iac-diagram.spec.ts`(15 シナリオ)

## Phase 4: 配布

- [x] T040 `src/app/index.ts`、`src/mcp/index.ts` に、HCL の wasm を足す。`scripts/smoke-app.mjs`、`scripts/smoke-mcp.mjs` に、構成図を足す
- [x] T041 Docker のイメージで、HCL の wasm が読めること(`pnpm prune --prod` のあと)

## Phase 5: 品質ゲート

- [x] T050 `format:check`、`lint`、`check:read-only`、`typecheck`、`test:coverage`、`lint:md`、`build`
- [x] T051 `test:mutation`(75 以上)
- [x] T052 E2E(この機能、変更ツリー、クラス図)、`docker build`、`app:package` の煙
- [ ] T053 CI がすべて緑であること。製品の記述の、人の承認
