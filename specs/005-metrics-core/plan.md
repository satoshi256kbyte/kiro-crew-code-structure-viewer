# Implementation Plan: 指標(カバレッジ、複雑度、結合度)

**Branch**: `feat/005-metrics-core` | **Date**: 2027-01-01 | **Spec**: [spec.md](spec.md)

**Input**: [spec.md](spec.md)、[docs/機能-指標.md](../../docs/機能-指標.md)、[クラス図の plan](../003-class-diagram/plan.md)

## Summary

指標の仕組み(定義、レポートの読み方、色の決め方、案内)を作り、3 つの指標を載せる。
カバレッジと複雑度は、新しい `GET /api/metrics` が、既存のレポートを読んで返す。結合度は、クラス図の関係から数え、`GET /api/class-diagram` の
クラスに `coupling` として足す。画面は、変更ツリーのバッジ、ファイルの表、箱の結合度、取れない指標の案内を出す。
新しい依存はない(XML は、決まった形だけを、自前の小さな読み取りで読む)。

- `src/core/metrics.ts`: 指標の定義(名前、向き、目安の数字)、`levelOf`(目安)、`judge`(変化と目安から色を決める)、差の数え方
- `src/core/metric-reports.ts`: レポートの読み取り(Cobertura、lcov、radon、ESLint、lizard)と、パスの結びつけ
- `src/core/metric-catalog.ts`: 言語と指標ごとの、レポートの探すパスと、読み取りの定義(指標を足すときは、ここに足す)
- `src/core/metrics-service.ts`: `loadMetrics`(ブランチの決定、変更したファイルの絞り込み、選んだブランチと基準のレポートの読み取り、`unavailable`)
- `src/core/metric-preferences.ts`: 「使わない」の一覧の、読み書きの形(ブラウザの保存の中身の、作り方と読み方)
- `src/core/ports.ts`: `WorkTreePort`(作業中のフォルダーのファイルを読む口)
- `src/adapters/work-tree.ts`: `WorkTreePort` の実装(リポジトリの中の普通のファイルだけ。シンボリックリンクで外へ出ない。大きさの上限)
- `src/core/class-diagram.ts`: `DiagramClass.coupling`(出る線の、重ならない相手の数。変更のないファイルから足したクラスは `null`)
- `src/server/app.ts`、`main.ts`: `GET /api/metrics`、`WorkTreePort` の受け渡し
- `src/web/`: `MetricBadges.tsx`(バッジ)、`MetricsPanel.tsx`(表と案内)、`HelpTip.tsx`(説明の部品。「図の見方」は、そのまま)、
  `metric-text.ts`(説明の文と、案内するツール)、
  `ChangeTree.tsx`(行の並びとバッジ)、`ClassDiagram.tsx`(箱の結合度。読み込みを、`ChangeTree` へ持ち上げる)、`style.css`

## Technical Context

**Language/Version**: TypeScript 6、Node.js 26

**Primary Dependencies**: 変更なし

**Storage**: なし(constitution VI)。「使わない」の選びは、ブラウザの `localStorage`

**Testing**: Vitest、fast-check、Playwright。対象は `test/fixtures/change-tree.ts` の小さなリポジトリ(`feature/metrics` を足し、
基準のコミットに、レポートと、それが指すファイルを足す)

**Target Platform**: Linux のコンテナ、手元のブラウザ

**Project Type**: web-service

**Performance Goals**: 100 ファイルの変更で 3 秒以内(SC-003)。レポートは、指標と言語ごとに、最大 5 つのパスを、上限つきで読む。ファイルの結びつけは、レポートのパスの表を 1
度作って引く

**Constraints**: 読み取り専用、テストもツールも動かさない、HTML を解釈させない、レポートの中身をログとエラーに書かない

**Scale/Scope**: 変更したファイル 300 まで(`notes.truncated`)。レポートは 10 MB まで

## 決め方の選択

| 案 | 判定 | 理由 |
| --- | --- | --- |
| レポートを、決まったパスの一覧から探す | **採用** | 読むパスが、リポジトリの中の決まったものだけになり、constitution II を守れる。案内の「レポートの作り方」と、同じ一覧を使える |
| リポジトリ全体から、レポートを検索する | 退ける | 遅い。意図しないファイル(依存のフォルダーなど)を読む |
| 選んだブランチの数字を、作業中のフォルダーだけから読む | 退ける | 編集中でないブランチを選ぶと、別のブランチの数字が混ざる |
| 選んだブランチの数字を、ブランチのコミットだけから読む | 退ける | レポートは、ふつう、コミットしない(`.gitignore`)。編集中の数字が見えない |
| 編集中なら作業中のフォルダー、なければブランチの中身 | **採用** | 編集中の数字が見え、別のブランチの数字は混ざらない |
| 基準の数字を CI のアーティファクトから読む | 退ける | この機能の外(spec の Assumptions)。基準は、コミットされたレポートだけ |
| XML を、依存(fast-xml-parser など)で読む | 退ける | 読むのは、Cobertura の `class` と `line` の属性だけ。依存を足すほどではない。入力は、10 MB までに限る |
| ファイルの複雑度を、関数の平均にする | 退ける | 1 つの複雑な関数が、単純な関数に埋もれる |
| 結合度を、サーバーの別の API にする | 退ける | クラス図の関係を、もう一度計算する。クラス図の `coupling` にすれば、同じ計算で済む |
| 結合度を、外部のツール(madge など)で数える | 退ける | 依存が増え、言語ごとに違う。クラス図の関係で足りる(仕様) |
| 「使わない」を、サーバー側の設定に覚える | 退ける | 書き込みと、データの置き場が要る(constitution I、VI)。対象のリポジトリには書けない |
| 「使わない」を、ブラウザの `localStorage` に覚える | **採用** | 書き込み先が、対象にもサーバーにもない。鍵に対象の名前を入れて、リポジトリごとに分ける。欠点は、ブラウザごとに覚えること |
| 説明の文と、案内するツールを、サーバーが返す | 退ける | 文字が、API の契約になる。画面の文は、画面に置く(API は、数字と `unavailable` だけ) |
| 指標の定義を、クラスや継承で作る | 退ける | 定義は、名前、向き、目安の数字だけの表。足すのは、表の 1 行と、読み取りの 1 つ(YAGNI) |

## 指標を足す形(FR-011)

- `src/core/metrics.ts` の `METRICS` に、`MetricId` の定義を 1 行足す(名前、向き、目安の数字)。
- ファイルの指標なら、`metric-catalog.ts` の `SOURCES` に、言語と指標ごとの、探すパスと読み取りを足す。
  クラスの指標なら、クラス図の項目に足す(結合度の形)。
- 画面の説明と案内は、`src/web/metric-text.ts` の表に足す。バッジ、表、案内の部品は、表を見て出すので、変えない。

## Constitution Check

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I 読み取り専用 | 合格 | 新しい外部コマンドの起動はない。作業中のフォルダーは、読むだけ(`readFile`、`realpath`、`stat`)。テストもツールも動かさない |
| II 中身と秘密 | 合格 | 読むパスは、決まった一覧だけ。シンボリックリンクで外へ出るものは断る。レポートの中身は、ログとエラーに書かない。ファイル名とクラス名は、Preact が文字として入れる |
| III 指標 | 合格 | 既存のレポートだけから読む。取れないものは「未取得」。言語ごとに、おすすめのツール、入れ方、作り方を案内。「使わない」と「戻す」がある。自動では入れない |
| IV テスト | 合格 | 読み取り、色の決め方、サービス、結合度は、ユニットとプロパティ。画面は、シナリオごとの E2E(9 個) |
| V 品質ゲート | 合格 | `docs/品質.md` の全ゲートを通す。しきい値は変えない |
| VI シンプル | 合格 | 新しい依存も、控えも、サーバー側の保存もない。ブラウザに覚えるのは、「使わない」だけ |

設計後の再確認: 合格(変更なし)。

## Design Feedback

| Target | Section | Change | Design PR | Status |
| --- | --- | --- | --- | --- |
| `docs/API.md` | `GET /api/metrics`(新規)、`GET /api/class-diagram`(`coupling`)、「決めたこと」 | 指標の API と、レポートの探し方と読み方、案内するツールを足す | [#11](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/pull/11) | Open |
| `docs/設定.md` | 「指標のレポート」、「ブラウザに覚えるもの」 | 環境変数は足さない。レポートを読む場所と、`localStorage` の鍵を足す | [#11](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/pull/11) | Open |
| `docs/技術スタック.md` | None | 変更なし(新しい依存はない) | None | None |
| 製品の記述 | `docs/機能-指標.md`(新しい文書) | この機能の PR で出す。人の承認が要る | None(この PR) | 承認待ち |

## Project Structure

### Documentation (this feature)

```text
specs/005-metrics-core/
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
├── core/metrics.ts, metric-reports.ts, metric-catalog.ts, metrics-service.ts, metric-preferences.ts
├── core/ports.ts, class-diagram.ts, class-diagram-service.ts
├── adapters/work-tree.ts
├── server/app.ts, main.ts
└── web/MetricBadges.tsx, MetricsPanel.tsx, HelpTip.tsx, metric-text.ts, ChangeTree.tsx, ClassDiagram.tsx,
style.css
test/
├── fixtures/change-tree.ts          # 基準にレポートと対象のファイルを足し、feature/metrics を足す
├── unit/ property/                  # 読み取り、色、サービス、結合度、作業中のフォルダー、サーバー
└── e2e-web/指標/                    # シナリオごとの E2E
```

**Structure Decision**: 001〜004 の分け方に沿う(`core` は純粋、`adapters` は外との口、`web` は画面)。

## Complexity Tracking

違反なし。

## あとの機能への分け目

この PR は、仕組みと、カバレッジ、複雑度、結合度までにする。重複コード、リント、TODO は、別の機能(`006`)で、上の「指標を足す形」に沿って足す。
