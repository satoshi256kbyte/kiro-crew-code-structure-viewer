# Tasks: CloudFormation と CDK の構成図

**Input**: [spec.md](spec.md)、[plan.md](plan.md)、[data-model.md](data-model.md)

テストを先に書き、失敗(赤)を確かめてから実装する。設計の PR(#25)の契約に、実装を合わせる。

## Phase 1: 準備

- [x] T001 `yaml` 2.9.1 を足す。SCA(OSV-Scanner。CI)を通す
- [x] T002 [P] `test/fixtures/iac-cfn.ts`(`feature/cfn`、`feature/cdk`、`feature/iac-multi`、`feature/cdk-none`、
  `feature/cdk-nobase`)

## Phase 2: 土台

- [x] T010 [P] 赤: `test/unit/template-parser.test.ts`(短い書き方、エイリアスの爆弾、入れ子、`__proto__`、未知のタグ)
- [x] T011 `src/adapters/template-parser.ts`
- [x] T012 [P] 赤: `test/unit/cfn-read.test.ts`、`test/unit/iac-rules-cfn.test.ts`
- [x] T013 `src/core/cfn-read.ts`、`src/core/iac-rules.ts` の `AWS::…` の行
- [x] T014 [P] 赤: `test/unit/iac-paths.test.ts`、`test/unit/iac-diagram-service-cfn.test.ts`、
  `test/unit/work-tree.test.ts`、`test/unit/git-adapter.test.ts`(実際の git と実際のファイル)、`test/unit/iac-app.test.ts`
- [x] T015 `src/core/iac-paths.ts`、`src/core/iac-diagram-service.ts`、`src/adapters/work-tree.ts`(`listWorkFiles`)、
  `src/server/app.ts` と、3 つの入口の配線

## Phase 3: 画面

- [x] T030 `src/web/IacDiagram.tsx`(形式の切り替え、`cdk.out` の案内)、`iac-text.ts`、`use-api.ts`、`style.css`
- [x] T031 赤から緑: `test/e2e-web/CloudFormationとCDKの構成図/cloudformation-cdk.spec.ts`(9 シナリオ)

## Phase 4: 配布

- [x] T040 サーバーの束に、`require` の橋(`yaml` は CommonJS)。`scripts/smoke-app.mjs`、`scripts/smoke-mcp.mjs` に、CloudFormation を足す
- [ ] T041 Docker のイメージで動くこと

## Phase 5: 品質ゲート

- [ ] T050 `format:check`、`lint`、`check:read-only`、`typecheck`、`test:coverage`、`lint:md`、`build`
- [ ] T051 `test:mutation`(75 以上)
- [ ] T052 E2E(この機能、構成図(Terraform)、変更ツリー、クラス図)、`docker build`、`app:package` の煙
- [ ] T053 CI がすべて緑であること。製品の記述の、人の承認
