# Data Model: CloudFormation と CDK の構成図

機能 10 の [data-model](../010-iac-terraform/data-model.md) に、次を足す。

| 名前 | 中身 |
| --- | --- |
| `IacSource` | `terraform`、`cloudformation`、`cdk`(`src/core/iac-model.ts`) |
| `TemplateValue` | テンプレートの値(JSON の形)。短い書き方は、長い書き方(`{"Ref": …}`)にそろえてある |
| `IacNote` に `macro` | `Transform` を使うテンプレートのリソース |
| `IacResource`(CloudFormation、CDK) | `id` は `<パス>:<論理 ID>`、`type` は `AWS::…`、`name` は論理 ID(CDK は構成のパス)、`kind` は `resource` か `module`(入れ子のスタック) |
| `IacDiagramResponse` | `source`、`sources` を足す。`notes` に `baseMissing`、`cdkOutMissing` を足す |

API の契約は [docs/API.md](../../docs/API.md)。
