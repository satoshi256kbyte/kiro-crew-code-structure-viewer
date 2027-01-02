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
- 読み手は、形式ごとに 1 つ。Terraform(`.tf`、`.tf.json`)、CloudFormation(テンプレートの JSON と YAML)、AWS CDK(すでにある `cdk.out` のテンプレート)の 3 つ。
  どれも、同じ形を返す。比較、判定、画面は、形式を知らない。
- 判定の表は、リソースの種類の名前(`aws_security_group`、`AWS::EC2::SecurityGroup` など)から、決まりへ引く。CloudFormation の種類は、表に別の名前で足してある。
  CDK のテンプレートは、CloudFormation と同じなので、同じ表を使う。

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

## 読み手(CloudFormation)

- 読むのは、変更したファイルのうち、拡張子が `.json`、`.yaml`、`.yml`、`.template` のもの。名前ではなく、**中身**で、テンプレートかどうかを決める。
  テンプレートとみなすのは、最上位に `Resources` の対応があり、かつ、`AWSTemplateFormatVersion` があるか、
  `Resources` の中に `Type` が `AWS::` か `Custom::` で始まるものがあるとき。
  読む前に、文字の中に `AWSTemplateFormatVersion`、または `Resources` と `AWS::` の両方があるものだけを、読み取りにかける(ふつうの JSON と YAML を、読み取りに回さない)。
  `node_modules`、`cdk.out`(次の節)の中、ロックファイル(`package-lock.json`、`pnpm-lock.yaml`、`yarn.lock`)は、対象にしない。
- 1 つのテンプレートは、1 つのファイルで完結する。ほかのファイルは、たどらない。リソースの `id` は、`<ファイルのパス>:<論理 ID>`。
  ファイルの場所を変えると、削除と追加になる(Terraform と同じ)。
- JSON は、JSON として読む。YAML は、`yaml`(eemeli/yaml)で、構文の木にして読み、`!Ref`、`!GetAtt`、`!Sub`、`!If`、`!Join` などの短い書き方(タグ)を、
  `{"Ref": ...}`、`{"Fn::GetAtt": ...}` の長い書き方にそろえる。
  どの形でも、型づけられた値(日時、バイナリ、独自の型)を作らない。タグは、名前だけを見て、コードは動かさない。
- 読み取りの守り(YAML の爆弾、巨大な入れ子):
  1 ファイル 1 MB まで(サービスの上限)。`maxAliasCount` は 100。展開した後の節の数は 200,000 まで、入れ子は 64 段まで。超えたら、読まずに「読めないファイル」に数える。
  キーの重複、読み取りの誤り(`errors`)があるときも、読めないファイル。未知のタグ(`!Foo`)は、読めないファイル(推測しない)。
- 値は、文字、数、真偽、一覧、対応、**参照**、**未解決**に、Terraform と同じ共通の形でそろえる。
  - `Ref`(リソース)と `Fn::GetAtt` は、`<種類>.<論理 ID>` と、`<種類>.<論理 ID>.<属性>` の参照にする。線も、これから引く。`DependsOn`、
    `Fn::Sub` の `${論理 ID}` の指す先にも線を引く。
  - `Parameters` の `Default` が文字か数のときは、`Ref` を、それで置き換える。`NoEcho` のときと、`Default` がないときは、未解決。
  - `Mappings` は、`Fn::FindInMap` の 3 つの引数がすべて決まるときだけ引く。
  - `Conditions` は、`Fn::Equals`、`Fn::Not`、`Fn::And`、`Fn::Or`、`Condition` の、引数が文字、数、真偽に決まるときだけ、決める。
    決まった `Fn::If` は、選ばれた方を読む。決まらないときは、未解決。リソースの `Condition` が偽に決まるときは、そのリソースを出さない。決まらないときは、未解決の断りを付ける。
  - `Fn::Join`、`Fn::Sub`、`Fn::Base64` は、中が文字にできるときに、1 つの文字にする。文字の中の、ほかのリソースと疑似パラメーター(`${AWS::Partition}` など)は、
    書かれた `${...}` のまま残す(「未解決」にはしない。環境で決まる値で、判定に使う所は、文字の頭か尻の決まった部分だけのため)。
  - `Fn::ImportValue`、`Fn::Select`(決まらないもの)、`Fn::Split`、`Fn::GetAZs`、`Fn::Cidr`、`Fn::Transform`、そのほかの関数は、未解決。
  - `Ref` が疑似パラメーター(`AWS::Region` など)だけのときは、未解決。`AWS::NoValue` は、その設定を、ないものとして読む。
- 入れ子のスタック(`AWS::CloudFormation::Stack`、`AWS::Serverless::Application`)は、モジュールと同じ、1 つの箱(`kind` は `module`、
  `source` は `TemplateURL` か `Location`)。中は開かない。
- 最上位に `Transform`(マクロ、SAM)があるテンプレートの、すべてのリソースに、メモ `macro` を付ける(展開したあとの姿とは違うことがある)。
  `Fn::ForEach::<名前>` は、展開せず、種類 `Fn::ForEach`、メモ `for-each` の箱 1 つにする。

## 読み手(AWS CDK)

- **`cdk synth` も、ほかのコードも、動かさない**(constitution I)。すでにできている出力(`cdk.out`)の、`*.template.json` を、CloudFormation と同じに読む。
- 読むフォルダー(CDK のアプリ)は、`cdk.json` のあるフォルダー。出力先は、`cdk.json` の `output`(文字で、リポジトリの中の相対パスのとき)。なければ `cdk.out`。
  フォルダーは 5 まで。`cdk.json` がなくても、コミットされた `cdk.out/*.template.json` があれば、その `cdk.out` を読む。
- 選んだブランチの先頭の出力は、そのブランチが、作業中のフォルダーでチェックアウトされているとき、**作業中のフォルダーの `cdk.out`** を先に読む
  (`cdk.out` は、ふつう、コミットしないため)。チェックアウトされていないとき、または作業中のフォルダーにないときは、先頭のコミットにある `cdk.out` を読む。
- 基準から分かれたところの出力は、そのコミットにある `cdk.out` だけ。ないときは、比べない。すべてのリソースを、変更のないものとして出し、「基準の `cdk.out` がないので、差は比べていません」と断る。
  権限、通信の印も付けない(比べる相手がない。全部を「追加」とすると、すべてが赤くなり、誤る)。
- 先頭の出力がどこにもないときは、図を出さず、案内を出す: 「cdk synth を実行して cdk.out を作ってください。Sabun-miru は自動では実行しません」と、
  コピーできるコマンド(`cd '<フォルダー>' && cdk synth`)。
- 箱の名前は、リソースの `Metadata` の `aws:cdk:path`(`ChatStack/ChatFunction/Resource` など)から、
  末尾の `/Resource` を除いたもの(`ChatStack/ChatFunction`)。
  パスがないリソースは、論理 ID。`id` は、CloudFormation と同じ `<ファイルのパス>:<論理 ID>`(論理 ID は、構成のパスから作られるので、変わりにくい)。
- 読み取りの量は、CloudFormation と同じ(1 MB、合計 300 ファイル)。`cdk.out` の、`*.template.json` だけを読む(`manifest.json`、`tree.json`、
  `asset.*`、`cdk.context.json` は読まない)。
  `cdk.out` の直下だけで、ステージの入れ子(`assembly-*/`)は読まない。
- 作業中のフォルダーのファイルは、リポジトリの中の、実体のファイルだけ(シンボリックリンクで外に出るものは読まない。constitution II)。

### 開いた問い: 「synth を実行」のボタン

モックには、「▶ synth を実行」のボタンがあった。**この機能では作らない**。`cdk synth` は、対象のリポジトリの**任意のコードを実行する**(アプリの TypeScript、Python など、
依存のインストール時のスクリプト、ネットワーク)。
constitution I は、「実行が要るものは、人が押したときだけ、実行の前に確認を出してから動かす」と書くが、安全に動かすには、次が要る。人の判断を待つ。

| 必要なもの | 中身の案 |
| --- | --- |
| constitution の改正(PR) | I に「対象のコードを動かすことがある(`cdk synth`)。隔離した環境で、人が確認したときだけ」と明記する。`check:read-only` の `child_process` の禁止に、例外を足す |
| 隔離 | ネットワークなし、対象は読み取り専用、書き込みは一時の場所だけ(コンテナ内の別のプロセス、または別のコンテナ)。時間の上限(60 秒)と、メモリの上限 |
| 確認の文 | 「対象のリポジトリのコードを実行します(cdk synth)。信頼できるリポジトリだけで押してください。」。押すたびに出す(覚えない) |
| 出力の置き場所 | 対象の `cdk.out` には書かない(読み取り専用)。一時の場所に出して、そこを読む |
| 依存の準備 | `node_modules` がないとき、`synth` は失敗する。自動で入れない(constitution III の考え方)。失敗の理由の案内だけ出す |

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

#### CloudFormation(と CDK)の権限

鍵と大きさは、Terraform と同じ(同じ鍵は、同じ決めごと)。見る場所は、`Properties` の次のパス。`[]` は、一覧のすべての要素。

| 種類 | 見るパス | 決めごと |
| --- | --- | --- |
| `AWS::IAM::Policy`、`AWS::IAM::ManagedPolicy`、`AWS::S3::BucketPolicy` | `PolicyDocument` | 上の「権限」の `Action`、`Resource`、`Principal` の 4 行 |
| `AWS::IAM::Role` | `AssumeRolePolicyDocument`、`Policies[].PolicyDocument` | 同上 |
| `AWS::IAM::User`、`AWS::IAM::Group` | `Policies[].PolicyDocument` | 同上 |
| `AWS::IAM::Role`、`AWS::IAM::User`、`AWS::IAM::Group` | `ManagedPolicyArns[]` | 末尾が `/AdministratorAccess`(`managed:admin`、3) |
| `AWS::S3::Bucket` | `AccessControl` | `PublicReadWrite`(`s3-acl:public-read-write`、3)、`PublicRead`(`s3-acl:public-read`、2)、`AuthenticatedRead`(`s3-acl:authenticated-read`、2) |
| `AWS::S3::Bucket` | `PublicAccessBlockConfiguration`(`BlockPublicAcls`、`BlockPublicPolicy`、`IgnorePublicAcls`、`RestrictPublicBuckets`) | この設定が**書かれていて**、4 つのうち `true` でないもの(書かれていないものを含む)(`s3-pab:<Terraform と同じ名前>`、2 が 1 つごと) |

- `AWS::S3::Bucket` に `PublicAccessBlockConfiguration` が**ないとき**は、数えない(Terraform と違う)。新しい S3 バケットは、サービスの側で、
  公開の遮断が既定で働くため。
  書かれた `false` は、その既定を、わざと外す決めなので、数える。遮断の設定を消したことは、広がったと見ない(開いた問い。PR に書く)。
- `true`、`false` が、`"true"`、`"false"` の文字で書かれていても、同じに読む。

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

#### CloudFormation(と CDK)の通信経路

鍵と大きさは、Terraform と同じ。全世界は `0.0.0.0/0` と `::/0`。

| 種類 | 見るパス | 決めごと |
| --- | --- | --- |
| `AWS::EC2::SecurityGroup` | `SecurityGroupIngress[]`(`CidrIp`、`CidrIpv6`、`IpProtocol`、`FromPort`、`ToPort`) | 全世界から入れる決め。大きさは、Terraform の入ってくる通信と同じ(3 / 2 / 1) |
| `AWS::EC2::SecurityGroupIngress` | 同じ名前の属性(リソース 1 つが、決め 1 つ) | 同上 |
| `AWS::EC2::NetworkAclEntry` | `RuleAction`(`allow`)、`Egress` が `true` でない、`CidrBlock`、`Ipv6CidrBlock`、`Protocol`、`PortRange`(`From`、`To`) | 全世界からの `allow`。大きさは、上と同じ。`Protocol` が `-1` か、`PortRange` がないときは、すべてのポート |
| `AWS::EC2::Route` | `DestinationCidrBlock`、`DestinationIpv6CidrBlock`、`GatewayId` | 全世界への道が、`AWS::EC2::InternetGateway` を指す(`Ref`)、または `igw-` で始まる(`route:igw`、2) |
| `AWS::EC2::Subnet` | `MapPublicIpOnLaunch` | `true`(`subnet:public-ip`、2) |
| `AWS::RDS::DBInstance` | `PubliclyAccessible` | `true`(`db:public`、3) |

- `AWS::EC2::SecurityGroupEgress`、`AWS::EC2::SecurityGroup` の `SecurityGroupEgress`、
  `AWS::EC2::NetworkAcl`(決めは `NetworkAclEntry` に書かれる)、`AWS::EC2::RouteTable`(道は `Route` に書かれる)は、見ない。
- `FromPort`、`ToPort` は、数か、数の文字。決まらないとき(未解決)は、Terraform と同じで、中(2)。

### 足し方

新しい決まりは、表(`src/core/iac-rules.ts` の一覧)に、種類の名前(Terraform は `aws_…`、CloudFormation は `AWS::…`)、属性、決めごとの鍵、大きさ、説明の文を足す。
判定の仕組みは、変えない。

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
| `cdk synth` を、自動で、またはボタンで動かす | 対象の任意のコードを実行する(constitution I)。改正、隔離、確認の文が要る(「開いた問い」)。この機能では、すでにある `cdk.out` を読むだけ |
| `cdk.out` の `manifest.json`、`tree.json` を読む | テンプレートだけで、箱、線、判定に足りる。構成の木は、`Metadata` の `aws:cdk:path` から取れる |
| CloudFormation の YAML: `js-yaml` 5.7.0(MIT)+ 自前のタグ | 値に変えて読むので、エイリアスの展開の上限と、タグの型を、自分で書く必要がある。`yaml` は、構文の木のまま読め、上限の設定(`maxAliasCount`)がある |
| CloudFormation の YAML: `yaml-cfn` 0.3.2 | 2022 年から更新がない。js-yaml に依存し、上の理由と同じ |
| CloudFormation の YAML: tree-sitter の YAML の文法(wasm) | 文法の依存が増える。値の型づけ(数、真偽)を自前で書く必要がある |
| CloudFormation の YAML: 正規表現 | 入れ子と、短い書き方(タグ)で壊れる |
| `cfn-lint`、`aws cloudformation validate-template` | 外のコマンドを動かす(constitution I)。ネットワークが要る |
