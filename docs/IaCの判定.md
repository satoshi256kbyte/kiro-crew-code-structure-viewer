# IaC の判定

IaC の構成図([機能-IaCの構成図.md](機能-IaCの構成図.md))の、作りと、権限・通信経路の判定の決まりです。
判定は、表(データ)にして、足せる作りにします。

## 作り

```text
ファイルの文字 ──(形式ごとの読み手)──> リソースの集まり(共通の形)──> 比較 ──> 構成図の応答
                                                                        ▲
                                              判定の表(リソースの種類ごとの決まり)
```

- 共通の形(リソースグラフ): リソースごとに、`種類`、`名前`、`設定`(名前と値の対応。入れ子は `a.b`、`a[0].b` に平らにする)、`指している先`(リソースの `id` の一覧)、
  `メモ`(決められなかったことの印)を持つ。形式に依存しない。比較、判定、画面は、この形だけを見る。
- 読み手は、形式ごとに 1 つ。Terraform(`.tf`、`.tf.json`)が最初。CloudFormation(`AWS::S3::Bucket` など)と、AWS CDK(`cdk synth` の結果)は、
  同じ形を返す読み手を足す。CDK は、`cdk synth` が要るので、人がボタンを押したときだけ動かす(constitution I)。このときも、比較、判定、画面は変えない。
- 判定の表は、リソースの種類の名前(`aws_security_group` など)から、決まりへ引く。CloudFormation の種類は、表に別の名前で足す。

## 読み手(Terraform)

- 文法は、tree-sitter の HCL(`@tree-sitter-grammars/tree-sitter-hcl`)を、WebAssembly で読む。`.tf.json` は、JSON として読む。
- 読むのは、`resource`、`module`、`data`、`variable`、`locals` のブロック。ほかは読み捨てる。
- 値は、文字、数、真偽、一覧、対応、**参照**(`aws_x.y.attr`)、**未解決**(関数、条件、`for`、データ、別のフォルダーの値)のどれかにする。
  `variable` の `default` と、`locals` は、同じフォルダーの中で、文字、数、真偽、一覧、対応で書かれたものだけを、置き換える。
  文字の中の `${...}` は、すべてが置き換えられたときだけ、1 つの文字にする。
- `jsonencode(x)` は `x` として読む。文字(ヒアドキュメントを含む)が JSON として読めるときは、読む。
- `data "aws_iam_policy_document" "x"` の `statement` は、`data.aws_iam_policy_document.x.json` を指す値に、置き換える(権限の決めとして読むため)。
- `count` が数なら、箱は 1 つで、数を添える。`for_each`、数でない `count` は、展開しない。`dynamic` ブロックも、展開しない。
- 指している先は、値の中の、`種類.名前`(と、`module.名前`)の形の参照。`[0]` や、`.attr` は、落とす。`depends_on` も含める。

## 秘密の扱い

- `.tfstate*`、`*.tfvars`、`*.tfvars.json`、`*.auto.tfvars*` は、読まない。変更にあれば、数だけを知らせる。
- 設定の名前が、`/pass(word)?|secret|token|api[_-]?key|private[_-]?key|access[_-]?key|credential/i` に合うとき、値を返さず、伏せる。違いの有無だけ返す。

## 権限と通信経路の判定

1 つのリソースに、**決めごと**(危険の大きさ 1〜3 の印)を数え、前と後で比べる。
リソースの前(追加では、なし)と後(削除では、なし)を、それぞれ数える。

- 後の合計が、前の合計より**大きい**: 広がった、開いた(赤)。
- 小さい: 狭まった、閉じた。後に決めごとが残れば黄、残らなければ緑。
- 同じ: 印を付けない。
- 権限と通信経路は、別に数える。

危険の大きさ: 大(3)は、すぐに事故になりうるもの。中(2)は、広すぎるが、使い道があるもの。小(1)は、見直してほしいもの。

### 権限

`Effect` が `Allow` の文だけを数える(`Deny` は、数えない)。`Condition` は、読まない(条件で絞られていても、数える)。

| 対象の種類(属性) | 決めごと(鍵) | 大きさ |
| --- | --- | --- |
| `aws_iam_policy`、`aws_iam_role_policy`、`aws_iam_user_policy`、`aws_iam_group_policy`(`policy`)、`aws_s3_bucket_policy`(`policy`)、`aws_iam_policy_document` を指す値 | `Action` が `*`(`action:*`) | 3 |
| 同上 | `Action` が `<サービス>:*`(`action:<サービス>:*`) | 2 |
| 同上 | `Resource` が `*`(`resource:*`) | 1 |
| 同上、`aws_iam_role`(`assume_role_policy`) | `Principal` が `*`、または `AWS` が `*`(`principal:*`) | 3 |
| `aws_iam_role_policy_attachment`、`aws_iam_user_policy_attachment`、`aws_iam_group_policy_attachment`、`aws_iam_policy_attachment`(`policy_arn`) | 末尾が `/AdministratorAccess`(`managed:admin`) | 3 |
| `aws_s3_bucket_acl`、`aws_s3_bucket`(`acl`) | `public-read-write`(`s3-acl:public-read-write`) | 3 |
| 同上 | `public-read`、`authenticated-read`(`s3-acl:<値>`) | 2 |
| `aws_s3_bucket_public_access_block`(`block_public_acls`、`block_public_policy`、`ignore_public_acls`、`restrict_public_buckets`) | 4 つのうち、`false` か、書かれていないもの(`s3-pab:<名前>`) | 2(1 つごと) |

- `aws_s3_bucket_public_access_block` だけは、リソースがないことを、4 つとも `false` とみなす。消すと広がる、追加して閉じると狭まる。
- 値が未解決のとき(変数、関数など)は、数えない。そのリソースに「未解決」のメモが付く。

### 通信経路

全世界は、`0.0.0.0/0` と `::/0`。

| 対象の種類(属性) | 決めごと(鍵) | 大きさ |
| --- | --- | --- |
| `aws_security_group`(`ingress` ブロック)、`aws_security_group_rule`(`type = "ingress"`)、`aws_vpc_security_group_ingress_rule`(`cidr_ipv4`、`cidr_ipv6`) | 全世界から。範囲が、22、3389、データベースのポート(1433、1521、3306、5432、5439、6379、9200、11211、27017)を含む、またはすべて(プロトコル `-1`、`0`〜`65535`) | 3 |
| 同上 | 全世界から。上のほかのポート | 2 |
| 同上 | 全世界から。80 か 443 だけ | 1 |
| `aws_network_acl`(`ingress` ブロック)、`aws_network_acl_rule`(`egress` でない) | `allow` で、全世界から。大きさは、上の 3 行と同じ | 3 / 2 / 1 |
| `aws_route`(`gateway_id`、`destination_cidr_block`、`destination_ipv6_cidr_block`)、`aws_route_table`(`route` ブロック) | 全世界への道が、インターネットゲートウェイ(`aws_internet_gateway` を指す、または `igw-` で始まる)を通る(`route:igw`) | 2 |
| `aws_subnet`(`map_public_ip_on_launch`) | `true`(`subnet:public-ip`) | 2 |
| `aws_db_instance`(`publicly_accessible`) | `true`(`db:public`) | 3 |

- ポートの値が未解決のときは、中(2)とみなす。
- 鍵は、`ingress:<プロトコル>:<開始>-<終了>:<cidr>` の形(セキュリティグループとネットワーク ACL)。同じ鍵は、1 つと数える。
- 出口(`egress`)は、見ない。

### 足し方

新しい決まりは、表(`src/core/iac-rules.ts` の一覧)に、種類の名前、属性、決めごとの鍵、大きさ、説明の文を足す。判定の仕組みは、変えない。

## 図の配置

画面で、決まった順序で並べる(ライブラリを使わない)。使う側を上、使われる側を下の層に置く。循環は、たどっている途中で切る。同じ層は、名前の順。

## 退けた案

| 案 | 退けた理由 |
| --- | --- |
| `terraform show -json`(計画の結果)を読む | 計画を作るには、`terraform plan` を動かす必要がある(constitution I)。ファイルとして置かれていれば読める案は、今回は入れない(YAGNI)。入れるときは、読み手を足すだけ |
| JavaScript の HCL の読み手(`hcl2-parser`、`@cdktf/hcl2json`) | Go を WebAssembly にしたもので、4 MB、2 MB と大きい。`hcl2-parser` は、2022 年から更新がない。tree-sitter は、すでに使っていて、同じ仕組みで足せる |
| npm の `tree-sitter-hcl` | セキュリティの保留用の空のパッケージ(`0.0.1-security`)。文法は入っていない |
| 正規表現で読む | 入れ子のブロックと、ヒアドキュメントで壊れる。クラス図の機能で、同じ案を退けた |
| 図のライブラリ(dagre、ELK) | 依存が増える。リソースの数(200 まで)では、単純な層の並びで足りる |
