# 要件の質の検査: CloudFormation と CDK の構成図

**Purpose**: 要件が、書けているか、あいまいでないか、そろっているかを確かめる(実装の確認ではない)
**Feature**: [spec.md](../spec.md)

## 読み取り

- [x] CHK010 `cdk synth` も、対象のコードも動かさないことが、決まっている(FR-007、plan の「開いた問い」)
- [x] CHK011 YAML の爆弾の上限が、数で決まっている(FR-003)
- [x] CHK012 作業中のフォルダーを読む条件(ブランチが開かれているとき)と、守り(リンクで外へ出ない)が決まっている(FR-008)
- [x] CHK013 読む上限(ファイル、大きさ、リソース、時間)が、数で決まっている(FR-011)

## 判定

- [x] CHK020 CloudFormation の判定の表が、見るパスで決まっている(docs/IaCの判定.md)
- [x] CHK021 決まらないもの(`Parameters`、`Conditions`、`ImportValue`、`Transform`)の扱いが、列挙されている(docs、Clarifications 4、5)
- [x] CHK022 基準に `cdk.out` がないときの扱いが決まっている(FR-009)
- [ ] CHK023 S3 の公開の遮断を消したことは、広がったと見ない。見るかどうかは、人の判断(Clarifications 12)
- [ ] CHK024 「synth を実行」のボタンは、人の判断と、constitution の改正を待つ(plan)

## 画面

- [x] CHK030 形式の切り替えを出す条件が決まっている(2 つ以上)
- [x] CHK031 `cdk.out` がないときの案内の文と、コマンドが決まっている

> 注記(2027-01-02、constitution 2.0.0): 対象のコマンド(`cdk synth` を含む)を動かすボタンは、constitution VII で、作らないと決まった。この文書の「人が押したときだけ」「開いた問い」は、当時の記録。
