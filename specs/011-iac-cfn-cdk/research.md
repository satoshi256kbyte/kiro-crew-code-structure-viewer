# Research: CloudFormation と CDK の構成図

## YAML の読み手

| 案 | 長所 | 短所 | 判断 |
| --- | --- | --- | --- |
| `yaml` 2.9.1(ISC、依存 0、686 KB) | `parseDocument` で、タグを付けたまま、構文の木で読める。`maxAliasCount`。`!Ref` などは、未知のタグの警告だけで、木に残る | 値に直す処理は、自分で書く | **採用** |
| `js-yaml` 5.7.0(MIT) + 自前のタグの型 | 広く使われている | 値に変えて読むので、エイリアスの展開と、タグごとの型を、自分で書く必要がある | 退ける |
| `yaml-cfn` 0.3.2 | CloudFormation のタグを、そのまま読める | 2022 年から更新がない。`js-yaml` に依存 | 退ける |
| tree-sitter の YAML(wasm) | 既存の仕組み | 文法の依存が増える。値の型づけを、自前で書く | 退ける |
| 正規表現 | 依存なし | 入れ子とタグで壊れる | 退ける |

`yaml` の動き(検証): `!Ref Foo` は、`tag: "!Ref"` のスカラーに、`!GetAtt [A, B]` は、`tag: "!GetAtt"` の一覧になる。
警告は `TAG_RESOLVE_FAILED` だけで、誤りではない。
エイリアスは `Alias` の節で、`resolve` してたどる(たどる数は、こちらで数えて、上限をかける)。

## CDK を動かさずに読む

- `cdk synth` は、対象のアプリのコードを動かす。動かさない。すでにある `cdk.out` の `*.template.json` は、CloudFormation そのもの。
- `Metadata` の `aws:cdk:path`(`ChatStack/ChatFunction/Resource`)に、構成の木が入っている。`manifest.json`、`tree.json` は、読まなくてよい。
- `cdk.out` は、ふつうコミットされない。作業中のフォルダーで開かれたブランチなら、作業中のフォルダーから読める。
  それ以外(ほかのブランチ)は、コミットされたものだけ。

## 基準に `cdk.out` がないとき

全部を「追加」にすると、すべての IAM、セキュリティグループが「広がった」になり、赤で埋まる。誤りなので、比べない。
先頭の構成だけを、変更のないものとして出し、断る。
