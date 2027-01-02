# Research: IaC の構成図

## HCL の文法の wasm

| 調べたもの | 結果 |
| --- | --- |
| npm `tree-sitter-hcl` | 0.0.1-security。空の保留パッケージ(2025-05)。使えない |
| npm `@tree-sitter-grammars/tree-sitter-hcl` 1.2.0 | Apache-2.0。`tree-sitter-hcl.wasm`、`tree-sitter-terraform.wasm` を含む。`install` は `node-gyp-build`(ネイティブ)。`peerDependencies: tree-sitter ^0.25` は、wasm だけを使うので満たさなくてよい |
| `web-tree-sitter` 0.27.3 で読めるか | `Language.load` で読め、`resource`、`module`、`variable`、`locals`、ヒアドキュメント、関数、`dynamic` を解析できた(`test/unit/hcl-parser.test.ts`) |
| `hcl2-parser` 1.0.3 | MIT。4 MB。2022 年から更新なし |
| `@cdktf/hcl2json` 0.21.0 | MPL-2.0。1.8 MB。Go の wasm。HCL を JSON にするが、位置や式の形は失われる |

## 文法の節の種類(このリポジトリで使うもの)

`config_file > body > (attribute | block)`。`block`: `identifier`、`string_lit`(ラベル)、`body`。`attribute`: `identifier`、`expression`。
`expression` の中身: `literal_value`(`numeric_lit`、`bool_lit`、`null_lit`、`string_lit`)、`template_expr`(`quoted_template`、`heredoc_template`)、
`variable_expr` + `get_attr` + `index`(参照)、`collection_value`(`tuple`、`object`)、`function_call`、`conditional`、`operation`、`for_expr`。

## 判定の元

- IAM の文: `Effect`、`Action`、`Resource`、`Principal`。`Deny` と `Condition` は、読まない。
- セキュリティグループ: `ingress` ブロック、`aws_security_group_rule`、`aws_vpc_security_group_ingress_rule`。全世界は `0.0.0.0/0`、`::/0`。
- S3 の公開の遮断: 4 つの設定。書かれていないときは `false`(AWS プロバイダーの既定)。
- 経路: `aws_route`、`aws_route_table` の `route`。インターネットゲートウェイを通る全世界への道。
