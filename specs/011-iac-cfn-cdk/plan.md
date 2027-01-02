# Implementation Plan: CloudFormation と CDK の構成図

**Branch**: `feat/011-iac-cfn-cdk` | **Date**: 2027-01-02 | **Spec**: [spec.md](spec.md)

**Input**: [spec.md](spec.md)、[docs/機能-CloudFormationとCDKの構成図.md](../../docs/機能-CloudFormationとCDKの構成図.md)、
[research.md](research.md)

## Summary

機能 10(Terraform)の、リソースグラフ(`IacResource`)、判定の表(`iac-rules.ts`)、比較(`iac-diagram.ts`)、API(`/api/iac-diagram`)、
画面(`IacDiagram.tsx`)に、
CloudFormation と AWS CDK を差し込む。作り直さない。足すのは、読み手(`cfn-read.ts`、`template-parser.ts`)、表の行、サービスの分岐、形式の切り替えと案内の画面。
CDK は、`cdk synth` を動かさず、すでにある `cdk.out` のテンプレートを、CloudFormation と同じに読む。

## Technical Context

| 項目 | 内容 |
| --- | --- |
| 言語、ランタイム | TypeScript、Node.js 26(束は Node 20 以上) |
| 依存(新規) | `yaml` 2.9.1(ISC。実行時の依存は 0)。SCA(OSV-Scanner)を通す |
| 保存 | なし(constitution VI) |
| 性能 | 100 ファイルの変更を、3 秒以内(ユニットテストで、実際の git でも確かめる) |

## 案の比較

### YAML の読み手

[research.md](research.md) の表のとおり。`yaml` の `parseDocument`(構文の木)を採る。

### CDK の入力

| 案 | 長所 | 短所 | 判断 |
| --- | --- | --- | --- |
| A. すでにある `cdk.out` のテンプレートを読む | 対象のコードを動かさない。CloudFormation の読み手を、そのまま使える | `cdk.out` がないと、出せない。基準にないことが多い | **採用** |
| B. `cdk synth` を、ボタンで動かす | いつでも最新 | 任意のコードの実行(constitution I)。下の「開いた問い」 | 入れない(人の判断) |
| C. CDK のソース(TypeScript など)を読む | 実行は要らない | 構成は、実行しないと決まらない(ループ、条件、L2 の展開) | 退ける |

### 基準に `cdk.out` がないとき

| 案 | 判断 |
| --- | --- |
| 全部を「追加」にする | すべての権限と通信が「広がった」になり、赤で埋まる。誤り。退ける |
| 比べず、すべてを「変更なし」で出し、断る | **採用** |
| 何も出さない | 構成が見えない。退ける |

## 決めたこと(その他)

- 形式の型は `IacSource`(`terraform`、`cloudformation`、`cdk`)。`sources` は、この差にあるもの。応答の形は、足すだけ(既存の利用者を壊さない)。
- 読み手の口は `TemplateParserPort`(`parse(path, source)` が、タグを長い書き方にそろえた、JSON の値を返す)。YAML の依存は、
  `src/adapters/template-parser.ts` だけ。
  `src/core/cfn-read.ts` は、値から `IacResource` を作る(純粋)。
- 作業中のフォルダーの `cdk.out` を読む口は、`WorkListPort`(`listWorkFiles`)。既存の `WorkTreePort` は変えず、既存の偽物を壊さない。`readWorkFile` は、
  リポジトリの外へ出るリンクを読まない。
- 文字の中の `${AWS::Partition}` などは、そのまま残し、「未解決」にしない(CDK の出力の、ほぼすべてに現れ、数が意味を失うため)。判定に使うのは、文字の頭か尻の決まった部分。
- `Parameters` の既定値は、`NoEcho` と `AWS::SSM::Parameter::Value<…>` のとき、置き換えない(秘密、または、値でなく鍵の名前)。
- S3 の公開の遮断は、CloudFormation では `PublicAccessBlockConfiguration` が書かれているときだけ数える。書かれていない(サービスの既定で遮断が働く)ものを数えると、
  すべてのバケットが赤くなる。
  遮断の設定を消したことは、広がったと見ない(既知の限界)。
- CDK のアプリは、`cdk.json` のあるフォルダー(5 まで)と、変更にある `cdk.out`。`cdk.json` の `output` は、リポジトリの中の相対パスのときだけ使う(constitution II)。
- `id` は `<パス>:<論理 ID>`。CDK の論理 ID は、構成のパスから作られるので、変わりにくい。
- 検出の読み取りは、拡張子で絞り、文字の印を見てから、読み取りにかける(ふつうの JSON、YAML を、読み取りに回さない)。読んだ結果は、そのまま図に使う(二度読まない)。
- 画面は、形式が 2 つ以上のときだけ、切り替えを出す。切り替えの選びは、ブランチを替えると初めに戻る。

## 開いた問い: 「synth を実行」のボタン(実装しない。人の判断を待つ)

`cdk synth` は、対象のリポジトリの、任意のコード(アプリの TypeScript や Python、依存のインストール時のスクリプト)を実行する。
constitution I は「実行が要るもの(例: `cdk synth`)は、人が押したときだけ、実行の前に確認を出してから動かす」と書くが、
`check:read-only` は、`child_process` を `src/adapters/git.ts` だけに許し、コンテナは対象を `:ro` で渡す。そのままでは、動かせない。
作るなら、次が要る。この機能では、作らない。

| 必要なもの | 案 |
| --- | --- |
| constitution の改正(PR) | I に、「対象のコードを動かすことがある(`cdk synth`)。隔離した環境で、人が確認したときだけ」を足す。`check:read-only` の `child_process` の禁止に、例外の場所(例: `src/adapters/synth.ts`)を足す |
| 隔離 | ネットワークなし、対象は読み取り専用、書き込みは一時の場所だけ。別のプロセス(または別のコンテナ)、時間の上限 60 秒、メモリの上限。`cdk` と `node_modules` は、対象のものを使う(Sabun-miru は、自動では入れない) |
| 確認の文 | 「対象のリポジトリのコードを実行します(cdk synth)。信頼できるリポジトリだけで押してください。」。押すたびに出す(覚えない)。「実行する」と「やめる」 |
| 出力の置き場所 | 対象の `cdk.out` には書かない。一時の場所を `--output` に渡し、そこを読む(読み取りの決まりを守る) |
| 失敗 | 依存がない、`cdk` がない、時間切れは、理由の案内だけ(ソースの中身を、ログとエラーに書かない) |
| テスト | 偽の `cdk` を使うユニットテスト。E2E は、確認の文と、押さない限り動かないこと |
| 画面 | 案内の下に、ボタン「synth を実行…」。押すと確認の文。実行中は、押せない |

## Constitution Check

| 原則 | 確認 |
| --- | --- |
| I 読み取り専用 | 外部コマンドは、`git` だけ。`cdk synth` も、ほかのコードも動かさない。`check:read-only` を変えない。作業中のフォルダーは、読むだけ(`listWorkFiles`、`readWorkFile`) |
| II 秘密 | 読むパスは、git が返したものと、決まった場所の `*.template.json` だけ。リポジトリの外へ出るリンクは読まない。秘密らしい値は伏せる。`NoEcho` の既定値は使わない。文字は `textContent` で入れる |
| III 推測しない | 決まらないものは「未解決」と断る。基準のない差は、比べない |
| IV テスト | ユニット、プロパティ、統合(実際の git と実際のファイル)、E2E(シナリオ 9 個に 1 つずつ)を先に書く |
| V 品質ゲート | すべて通す。新しい依存は SCA |
| VI シンプル | 1 プロセス。保存なし。依存は 1 つ |

## Design Feedback

| Target | Section | Change | Design PR | Status |
| --- | --- | --- | --- | --- |
| `docs/API.md` | `GET /api/iac-diagram` | `source`、`sources`、`notes.baseMissing`、`notes.cdkOutMissing`、メモ `macro`、`unknown-source`、読み方の決まり | [#25](https://github.com/satoshi256kbyte/sabun-miru/pull/25) | Open |
| `docs/IaCの判定.md` | 読み手、表、退けた案 | CloudFormation、CDK の読み手、表の行、YAML の比較、開いた問い | [#25](https://github.com/satoshi256kbyte/sabun-miru/pull/25) | Open |
| `docs/技術スタック.md` | 「YAML の解析」 | `yaml` 2.9.1 | [#25](https://github.com/satoshi256kbyte/sabun-miru/pull/25) | Open |
| `docs/品質.md` | 煙の確かめ | CloudFormation を足す(2 行) | [#25](https://github.com/satoshi256kbyte/sabun-miru/pull/25) | Open |
| 製品の記述 | `docs/機能-CloudFormationとCDKの構成図.md`(新規) | この機能の PR で出す。人の承認が要る | None(この PR) | 承認待ち |
| 製品の記述 | `docs/機能-IaCの構成図.md` | 「あとの機能で足します」の 1 文を、新しい文書への案内にする | None(この PR) | 承認待ち |
| `README.md` | 「構成図(IaC)を見るときの注意」 | CloudFormation と CDK も読むこと。`cdk synth` は動かさないこと | None(この PR) | 人向けの説明 |
| `docs/プロダクト概要.md` | 機能の一覧 | 変更なし(5 に、すでにある) | None | None |
| constitution | I | 変更なし。「synth を実行」のボタンを作るときは、先に改正する | None | 開いた問い |

## 品質の設定

- `vitest.config.ts`、`stryker.config.json` は、変えない(`src/core/**`、`src/adapters/**` がすでに対象)。
- `src/web/**` は、カバレッジと変異の対象外。画面の決まりは、E2E で確かめる。

## Project Structure

```text
src/
├── core/cfn-read.ts                 # テンプレートの値 → IacResource(純粋)
├── core/iac-model.ts                # IacSource、TemplateValue、メモ macro を足す
├── core/iac-paths.ts                # テンプレートの候補、cdk.out の見分け方を足す
├── core/iac-rules.ts                # AWS::… の行を足す
├── core/iac-diagram-service.ts      # 形式の選び、CloudFormation と CDK の読み込み
├── core/ports.ts                    # TemplateParserPort、WorkListPort
├── adapters/template-parser.ts      # JSON、YAML → 値(上限つき)
├── adapters/work-tree.ts            # listWorkFiles を足す
├── server/app.ts                    # source のクエリ、templateParser
└── web/{IacDiagram,iac-text,use-api}.tsx など  # 形式の切り替え、cdk.out の案内
test/
├── fixtures/iac-cfn.ts
├── unit/{template-parser,cfn-read,iac-rules-cfn,iac-diagram-service-cfn,iac-paths}.test.ts、git-adapter.test.ts、work-tree.test.ts
└── e2e-web/CloudFormationとCDKの構成図/
```

**Structure Decision**: 機能 10 の分け方(`core` は純粋、`adapters` は外との口、`web` は画面)に沿う。

## Complexity Tracking

違反なし。

> 注記(2027-01-02、constitution 2.0.0): 対象のコマンド(`cdk synth` を含む)を動かすボタンは、constitution VII で、作らないと決まった。この文書の「人が押したときだけ」「開いた問い」は、当時の記録。
