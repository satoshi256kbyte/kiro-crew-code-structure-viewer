# Feature Specification: CloudFormation と CDK の構成図

**Feature Branch**: `feat/011-iac-cfn-cdk`

**Created**: 2027-01-02

**Status**: Draft

**Input**: "IaC の構成図の続き。CloudFormation と AWS CDK を、Terraform と同じ、リソースグラフ、判定の表、API(`/api/iac-diagram`)、画面に差し込む(作り直さない)。
CloudFormation は、JSON と YAML(短い書き方 `!Ref` `!GetAtt` `!Sub` `!If` `!Join` など)を静的に読む。名前でなく中身で見つける。
CDK は、`cdk synth` も対象のコードも動かさない(constitution I)。すでにある `cdk.out/*.template.json` を読み、`aws:cdk:path` を箱の名前にする。
`cdk.out` がないときは、案内(コピーできるコマンド付き)を出す。「synth を実行」のボタンは作らない。開いた問いと設計の案を、plan.md と PR に書く。
図のタブに、形式の切り替え(Terraform / CloudFormation / CDK)。上限と守りは、機能 10 と同じ。単体の画面と Kiro Crew の App の両方で動く。"

製品の振る舞い(決まりとシナリオ)は [docs/機能-CloudFormationとCDKの構成図.md](../../docs/機能-CloudFormationとCDKの構成図.md) が正(人の承認が要る)。
API の契約と判定の表は、[docs/API.md](../../docs/API.md)、
[docs/IaCの判定.md](../../docs/IaCの判定.md)(設計の PR [#25](https://github.com/satoshi256kbyte/sabun-miru/pull/25))。
この文書は、それを要件に落とす。同じ内容を、ここには書き写さない。

## Clarifications

`/speckit.clarify` の質問と、採った答え(おすすめ)。PR の本文にも、同じ表を書く。

| # | 質問 | 採った答え(おすすめ) | 理由 |
| --- | --- | --- | --- |
| 1 | YAML を、どのライブラリで読むか | `yaml` 2.9.1(ISC)。`parseDocument` で構文の木にして、こちらで値に直す | 短い書き方のタグを、型づけなしで扱える。`maxAliasCount` がある。依存 0。plan の比較 |
| 2 | YAML の爆弾(エイリアスの展開)を、どう防ぐか | `maxAliasCount` 100、展開後の節 200,000、入れ子 64、1 MB。超えたら「読めないファイル」 | 推測で一部だけ読まない。サービスを止めない |
| 3 | テンプレートを、どう見つけるか | 拡張子(`.json`、`.yaml`、`.yml`、`.template`)を絞り、文字に `AWSTemplateFormatVersion` か、`Resources` と `AWS::` がある場合だけ読み取る。読み取ったあと、`Resources` の形で確定 | 依頼どおり。ふつうの JSON、YAML を、読み取りに回さない |
| 4 | `Parameters`、`Conditions`、`Mappings` | 書かれた値だけで決まるときだけ置き換える。`NoEcho` は置き換えない。決まらないものは「未解決」 | 推測しない。Terraform の変数と同じ考え方 |
| 5 | 文字の中の `${AWS::Partition}` など | 書かれた `${...}` のまま文字に残し、「未解決」にしない | CDK の出力は、ほぼすべてに現れる。「未解決」が並ぶと、数が意味を失う。判定に使うのは、文字の頭か尻の決まった部分 |
| 6 | 入れ子のスタックは | モジュールと同じ、1 つの箱(`TemplateURL` を添える) | 別のファイル、別の場所は、静的には決まらない。依頼どおり |
| 7 | CDK を、どう読むか | すでにある `cdk.out` の `*.template.json` だけ。`cdk synth` は動かさない | constitution I |
| 8 | CDK の先頭の出力は、どこから | そのブランチが、作業中のフォルダーで開かれているときは、そこの `cdk.out` を先に。なければ、先頭のコミットの `cdk.out` | `cdk.out` は、ふつうコミットしない |
| 9 | 基準に `cdk.out` がないとき | 比べず、すべて「変更なし」で出し、断る。印は付けない | 「全部が追加」とすると、全部が赤くなり、誤る |
| 10 | CDK のとき、`cdk.json` の `output` | 文字で、リポジトリの中の相対パスのときだけ使う。ほかは、`cdk.out` | 決まった場所だけを読む(constitution II) |
| 11 | 「synth を実行」のボタン | 作らない。案内とコマンドだけ。開いた問いと設計の案を plan に書く | 対象の任意のコードを動かす。constitution の改正と、人の判断が要る |
| 12 | S3 の公開の遮断(CloudFormation) | `PublicAccessBlockConfiguration` が書かれているときだけ数える。ないときは数えない | S3 の既定で遮断が働く。全バケットが赤くなるのを避ける。消したことは見ない(開いた問い) |
| 13 | 画面の形式の切り替え | 2 つ以上あるときだけ出す。初めは、Terraform、CloudFormation、CDK の順の最初 | 1 つなら、余計な部品を出さない |
| 14 | API の形 | `/api/iac-diagram` に、`source` のクエリ、`source`、`sources` の応答を足す。形式ごとの API は作らない | 依頼「再利用し、作り直さない」。既存の利用者を壊さない |
| 15 | 構成の木(CDK の階層)の描き方 | 箱の名前に、構成のパスを出すだけ。入れ子の枠は描かない | YAGNI。層の並びで足りる |

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 変更した CloudFormation が、図で見える (Priority: P1)

**Independent Test**: `test/fixtures/` のリポジトリの、テンプレートを変えたブランチを開く。

**Acceptance Scenarios**:

1. **Given** 変更したテンプレートがある、**When** 構成図を開く、**Then** リソースが箱で出る。テンプレートでないファイルは出ない(`テンプレートを中身で見つける`)
2. **Given** 追加、更新、削除、指している先、**When** 見る、**Then** 色と線が出る(`変更の色と線`)
3. **Given** `s3:*` が増えた、**When** 見る、**Then** 赤、🔒、知らせ(`権限が広がった`)
4. **Given** 既定値を全世界に変えた、**When** 見る、**Then** 赤、🌐、知らせ(`通信経路が開いた`)
5. **Given** 決まらない条件、入れ子のスタック、`Transform`、巨大な YAML、**When** 見る、**Then** 断りが出る(`読み切れないもの`)

### User Story 2 - CDK の構成が、見える (Priority: P1)

**Acceptance Scenarios**:

1. **Given** `cdk.out` が基準と先頭にある、**When** 見る、**Then** 構成の名前の箱、色、印(`CDKの構成`)
2. **Given** `cdk.out` がない、**When** 見る、**Then** 案内とコマンド。実行しない(`cdkoutがない`)
3. **Given** 基準に `cdk.out` がない、**When** 見る、**Then** 比べず、断る(`基準にcdkoutがない`)

### User Story 3 - 形式を切り替える (Priority: P2)

1. **Given** 差に 3 つの形式がある、**When** 切り替える、**Then** その形式の図になる(`形式を切り替える`)

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `GET /api/iac-diagram` に、クエリ `source`、応答の `source`、`sources`、`notes.baseMissing`、`notes.cdkOutMissing`、
  メモ `macro` を足す(契約は docs/API.md)。
  `source` が 3 つの値でなければ、400 `unknown-source`。既存の応答の形は、変えない(足すだけ)。
- **FR-002**: CloudFormation の読み手は、JSON と YAML を、共通の形(`IacResource`)にする。比較、判定、API、画面は、形式を知らない(作り直さない)。
- **FR-003**: YAML は、`yaml` の `parseDocument` で読む。短い書き方のタグは、名前だけを見て、長い書き方にそろえる。コードは動かさず、型づけられた値は作らない。
  上限: `maxAliasCount` 100、節 200,000、入れ子 64、1 MB。未知のタグ、読み取りの誤り、キーの重複は、読めないファイル。
- **FR-004**: テンプレートは、中身で見つける(決まりは docs/IaCの判定.md)。`node_modules`、`cdk.out`、ロックファイル、鍵や認証情報のファイルは対象外。
- **FR-005**: 置き換え(`Parameters`、`Mappings`、`Conditions`、`Fn::Join`、`Fn::Sub`、`Fn::If`)は、決まるときだけ。決まらないものは、推測せず「未解決」。
- **FR-006**: 権限と通信経路の判定は、Terraform と同じ、決めごとの表と、危険の大きさの合計の比較。CloudFormation の種類の行を、表に足す(`src/core/iac-rules.ts`)。
  判定の仕組みは、変えない。
- **FR-007**: CDK は、`cdk.out` の `*.template.json` を、CloudFormation と同じに読む。`cdk synth` も、ほかの外部コマンドも、動かさない。
  `check:read-only` を変えない。
- **FR-008**: CDK の先頭は、そのブランチが、作業中のフォルダーで開かれているとき、そこの `cdk.out` を先に読む(`WorkTreePort`、読むだけ。リポジトリの外を指すリンクは、読まない)。なければ、
  先頭のコミット。基準は、コミットだけ。
- **FR-009**: 基準に `cdk.out` がないときは、比べない(すべて `unchanged`、印なし、`notes.baseMissing`)。先頭にないときは、`notes.cdkOutMissing`。
- **FR-010**: 画面は、形式の切り替え(2 つ以上のとき)と、`cdk.out` の案内(コピーできるコマンド付き)を足す。赤い知らせ、印、チェック、「図の見方」は、どの形式でも同じ。
  「synth を実行」のボタンは、ない。
- **FR-011**: 上限と守りは、機能 10 と同じ。リソース 200、ファイル 300、1 MB、同時に 8。100 ファイルの変更を、3 秒以内(ユニットテスト)。読むパスは、git が返したもの、
  または決まった場所の `*.template.json` だけ。
  ソースの中身は、ログとエラーに書かない。
- **FR-012**: 新しい依存は、`yaml` 1 つ。SCA を通す。束(MCP、App)と Docker のイメージで動く。
- **FR-013**: 機能 10 の動きは変えない。Terraform、変更ツリー、クラス図の E2E が通る。

### Key Entities

- **リソース(`IacResource`)**: 機能 10 と同じ。CloudFormation、CDK は、`type` が `AWS::…`、`id` が `<パス>:<論理 ID>`。
- **形式(`IacSource`)**: `terraform`、`cloudformation`、`cdk`。

## Success Criteria *(mandatory)*

- **SC-001**: 9 個のシナリオ(`docs/機能-CloudFormationとCDKの構成図.md`)の E2E が通る。Terraform の構成図、変更ツリー、クラス図の E2E も通る。
- **SC-002**: `format:check`、`lint`、`check:read-only`、`typecheck`、`test:coverage`、`lint:md`、`build`、
  `test:mutation`(75 以上)、Docker のビルド、`app:package` の煙が通る。
- **SC-003**: 100 ファイルの CloudFormation の変更を、3 秒以内に返す。
- **SC-004**: YAML の爆弾は、読まれず、サーバーが止まらない(ユニットテスト)。
- **SC-005**: `cdk synth` を動かす道がない(`check:read-only` が通り、`child_process` を使うのは `src/adapters/git.ts` だけ)。

## Not Verified

- Kiro Crew の本物のダッシュボードの、右パネルのタブの中での、形式の切り替えと案内の見え方。
- 実際の、大きな CDK のアプリ(数十のスタック)の `cdk.out`。ステージの入れ子(`assembly-*/`)は、読まない。
- 作業中のフォルダーの `cdk.out` の読み取りは、実際の git と実際のファイルの統合テストで確かめた。ブラウザの E2E は、ない(E2E の対象のリポジトリの、開いているブランチに、CDK がないため)。
- SAM(`AWS::Serverless::*`)は、箱は出るが、判定の表がない(`macro` の断りが付く)。

> 注記(2027-01-02、constitution 2.0.0): 対象のコマンド(`cdk synth` を含む)を動かすボタンは、constitution VII で、作らないと決まった。この文書の「人が押したときだけ」「開いた問い」は、当時の記録。
