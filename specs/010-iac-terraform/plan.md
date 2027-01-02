# Implementation Plan: IaC の構成図(Terraform)

**Branch**: `feat/010-iac-terraform` | **Date**: 2027-01-02 | **Spec**: [spec.md](spec.md)

**Input**: [spec.md](spec.md)、[docs/機能-IaCの構成図.md](../../docs/機能-IaCの構成図.md)、[research.md](research.md)

## Summary

選んだブランチの、変更した Terraform(`.tf`、`.tf.json`)と、同じフォルダーの、変更のない Terraform を、基準から分かれたところと先頭で、
読み取り専用の git(`cat-file`、`ls-tree`)で読み、tree-sitter の HCL の文法(wasm)で、形だけを調べる。
読み手は、形式に依存しない共通の形(リソースグラフ)を返す。比較、権限と通信経路の判定、API、画面は、その形だけを見る。
CloudFormation と AWS CDK は、あとの機能で、同じ形を返す読み手を足す。
画面は、クラス図の隣に「構成図」のタブを足し、開いたときに `GET /api/iac-diagram` を呼ぶ。決まった順序の、層の並びで SVG に描く。
`terraform` は動かさない。`.tfstate`、`.tfvars` は読まない。新しい実行時の依存は、HCL の文法の wasm だけ。

## Technical Context

| 項目 | 内容 |
| --- | --- |
| 言語、ランタイム | TypeScript、Node.js 26(束は Node 20 以上) |
| 依存 | `@tree-sitter-grammars/tree-sitter-hcl` 1.2.0(Apache-2.0、wasm だけを使う。`allowBuilds` で、ネイティブのビルドは動かさない)。`web-tree-sitter` は既存 |
| 保存 | なし(constitution VI) |
| テスト | Vitest(ユニット、プロパティ)、Playwright(E2E)、StrykerJS |
| 性能 | 100 ファイルの変更を、3 秒以内(ユニットテストで確かめる) |
| 対象 | Terraform(HCL、JSON)。AWS のリソースの判定 |

## 案の比較

### Terraform の入力

| 案 | 長所 | 短所 | 判断 |
| --- | --- | --- | --- |
| A. tree-sitter の HCL を、wasm で読む(静的) | 道具を動かさない。クラス図と同じ仕組み。`.tf` の書かれたままの形が分かる | 変数、関数、`for_each` は、決められない | **採用(主)** |
| B. JavaScript の HCL の読み手(`hcl2-parser`、`@cdktf/hcl2json`) | 値の評価が少し進む | Go の wasm で 2〜4 MB。`hcl2-parser` は 2022 年から更新なし。2 つ目の wasm の仕組みが増える | 退ける |
| C. `terraform show -json`(計画)を読む | 変数と `for_each` が展開済みで、正確 | 計画を作るには、`terraform plan` を動かす必要がある(constitution I)。置かれたファイルは、多くのリポジトリにない | 入れない(YAGNI)。入れるときは、読み手を足すだけ |
| D. 正規表現 | 依存なし | 入れ子とヒアドキュメントで壊れる | 退ける |

### HCL の文法の wasm

| 案 | 判断 |
| --- | --- |
| `@tree-sitter-grammars/tree-sitter-hcl` 1.2.0(`tree-sitter-hcl.wasm` を含む。Apache-2.0。2025-10 公開) | **採用**。ABI が `web-tree-sitter` 0.27.3 で読めることを、テストで確かめた |
| npm の `tree-sitter-hcl` | 0.0.1-security(空の保留パッケージ)。文法が入っていない |
| `tree-sitter-wasms` などの、まとめたパッケージ | 更新が止まっている、要らない言語まで含む(技術スタック.md で退けた案) |

`pnpm audit` 相当の SCA は、CI の OSV-Scanner で通す。ネイティブのビルド(`node-gyp-build`)は、`pnpm-workspace.yaml` の `allowBuilds: false` で動かさない。

### 図の配置

| 案 | 判断 |
| --- | --- |
| 自前の層の並び(使う側が上、使われる側が下。循環は切る。同じ層は、使っている側の位置の平均の順) | **採用**。200 箱までなら足りる。依存が増えない。決まった順序 |
| dagre、ELK | 依存が増える。200 箱では、過剰(YAGNI) |

### 「広がった」の決め方

| 案 | 判断 |
| --- | --- |
| 決めごとの鍵の集合の差(増えた鍵があれば広がった) | `*` から `s3:*` への縮小を、広がったと誤る |
| 危険の大きさ(1〜3)の合計の増減 | **採用**。縮小と拡大が素直。表に足すだけで増やせる |

## 決めたこと(その他)

- 読み手の口は `HclParserPort`(`parse(path, source)` がブロックの木を返す)。共通の形は `IacResource`(`src/core/iac-model.ts`)。
  CloudFormation を足すときは、`CloudFormationParserPort` のような口と、共通の形への変換を足すだけ。`iac-diagram.ts`、`iac-rules.ts` は、形だけを見る。
- ファイルの一覧は、`TreeListPort`(`git ls-tree -r -z --name-only`)。`GitPort` には足さない(既存のテストの偽物を、変えないため)。
- 基準側の読み方は、クラス図と同じ(`readBaseFile` は、`merge-base` のコミット)。
- 変更のないファイルは、同じ中身なので、1 度だけ(先頭から)読み、前後に使う。
- 形が崩れたファイルは、前後どちらにも使わず「読めないファイル」に数える。一部だけ読むと、前後の比べが狂うため。
- 変数の置き換えは、`default` が文字、数、真偽、一覧、対応だけのとき。`var.x` は、`local.x` と同様に、書かれた式そのもの(奥をたどる `var.o.a` は、置き換えない)。
- `aws_iam_policy_document` は、`data.aws_iam_policy_document.<名前>.json` の参照だけを、`{ Statement: [...] }` に置き換える。
- 秘密らしい設定の名前の判定は、`/pass(word)?|secret|token|api[_-]?key|private[_-]?key|access[_-]?key|credential/i`。文字と数の値だけを伏せる(参照、未解決は、式の文字で、秘密ではない)。
- `.tf.json` は、`resource`、`data`、`module`、`variable`、`locals` だけを、HCL と同じ形にする。
- 画面の「広がった」の赤は、変更の色(枠)より優先する。変更の色は、箱の左の帯で、いつも残す。

## Constitution Check

| 原則 | 確認 |
| --- | --- |
| I 読み取り専用 | git は `cat-file`、`ls-tree`、`diff`、`merge-base` だけ。`terraform` も、ほかの道具も動かさない。`check:read-only` を変えない |
| II 秘密 | `.tfstate`、`.tfvars`、鍵のファイルは読まない。秘密らしい設定の値は出さない。文字は `textContent` で入れる(Preact)。ソースの中身は、ログ、エラーに書かない |
| III 推測しない | 決められないものは「未解決」と出し、断る(画面と文書) |
| IV テスト | ユニット、プロパティ、E2E(シナリオ 15 個に 1 つずつ)を先に書く |
| V 品質ゲート | すべて通す。新しい依存は SCA |
| VI シンプル | 1 プロセス。保存なし。依存は wasm 1 つ。ライブラリの図は使わない |

## Design Feedback

| Target | Section | Change | Design PR | Status |
| --- | --- | --- | --- | --- |
| `docs/API.md` | `GET /api/iac-diagram`、「決めたこと」 | 契約(応答、エラー、読み方の決まり) | [#23](https://github.com/satoshi256kbyte/sabun-miru/pull/23) | Open |
| `docs/IaCの判定.md` | 新規 | 作り、判定の表、足し方、退けた案 | [#23](https://github.com/satoshi256kbyte/sabun-miru/pull/23) | Open |
| `docs/技術スタック.md` | 「IaC の構成図の解析(HCL)」 | HCL の文法の依存 | [#23](https://github.com/satoshi256kbyte/sabun-miru/pull/23) | Open |
| `docs/README.md` | 索引 | 新しい文書 | [#23](https://github.com/satoshi256kbyte/sabun-miru/pull/23) | Open |
| 製品の記述 | `docs/機能-IaCの構成図.md`(新規) | この機能の PR で出す。人の承認が要る | None(この PR) | 承認待ち |
| `docs/プロダクト概要.md` | 機能の一覧 | 変更なし(5「IaC の構成図」が、すでにある) | None | None |
| `docs/品質.md` | 煙の確かめ | 「クラス図」の確かめに、構成図を足す(1 行) | [#23](https://github.com/satoshi256kbyte/sabun-miru/pull/23) | Open |

## 品質の設定

- `vitest.config.ts`、`stryker.config.json` は、`src/core/**`、`src/adapters/**`、`src/server/**` をすでに対象にしている。変えない。
- `src/web/**` は、カバレッジと変異の対象外(これまでの機能と同じ)。画面の決まりは、E2E で確かめる。画面の配置(`iac-layout.ts`)は、ユニットテストを書く。

## Project Structure

### Documentation (this feature)

```text
specs/010-iac-terraform/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/api.md
├── checklists/
├── analysis.md
└── tasks.md
```

### Source Code (repository root)

```text
src/
├── core/iac-model.ts            # 形式に依存しない、リソースの形と、読み手の値の型(純粋)
├── core/iac-resolve.ts          # 変数と locals の置き換え、リソースの組み立て(純粋)
├── core/iac-rules.ts            # 権限と通信経路の決めごとの表(純粋)
├── core/iac-diagram.ts          # 前後の比較、印、線(純粋)
├── core/iac-diagram-service.ts  # git から読み、組み立てる
├── core/iac-paths.ts            # パスの見分け方
├── adapters/tree-sitter-loader.ts # 解析の道具と文法の wasm の共有(クラス図と共通)
├── adapters/hcl-parser.ts       # HclParserPort の実装(HCL、JSON)
├── adapters/git.ts              # ls-tree を足す
├── server/app.ts                # GET /api/iac-diagram
└── web/{DiagramTabs,IacDiagram}.tsx、iac-layout.ts、iac-text.ts
test/
├── fixtures/iac.ts              # feature/iac、feature/iac-narrow
├── unit/ property/              # 読み手、置き換え、表、比較、サービス、API、配置
└── e2e-web/IaCの構成図/
```

**Structure Decision**: 001〜009 の分け方(`core` は純粋、`adapters` は外との口、`web` は画面)に沿う。

## Complexity Tracking

違反なし。
