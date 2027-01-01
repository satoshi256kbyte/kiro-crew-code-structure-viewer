# Implementation Plan: 結合度の変化

**Branch**: `feat/006-coupling-change` | **Date**: 2027-01-01 | **Spec**: [spec.md](spec.md)

**Input**: [spec.md](spec.md)、[docs/機能-結合度の変化.md](../../docs/機能-結合度の変化.md)、[指標の plan](../005-metrics-core/plan.md)、
[クラス図の plan](../003-class-diagram/plan.md)

## Summary

クラス図の `coupling`(結合度)に、基準から分かれたところの同じクラスの結合度 `baseCoupling` を足し、箱のバッジに差(`▲M`、`▼M`、`±0`)を出す。
基準の数は、変更したファイルの基準の中身(すでに解析している)と、そこから 1 段の、変更のないファイルのクラス(基準のコミットで探す)から、
選んだブランチと同じ決まりで数える。新しい依存はない。

- `src/core/class-diagram.ts`: 線と相手の数え込みを `linkEntries` に取り出す。`baseCouplings`(基準の集まりから、`id` ごとの結合度の表を返す)を足す。
  `buildDiagram` に、基準の集まりを渡せるようにし、`DiagramClass.baseCoupling` を返す
- `src/core/class-diagram-service.ts`: 変更したファイルの基準の解析結果を使い回して、基準の集まりを作る。基準の外部のクラスを、基準のコミットで探して足す
- `src/core/ports.ts`、`src/adapters/git.ts`: `GitPort.findBaseClassFiles`(分かれたコミットでの `git grep`。読み取りだけ)
- `src/core/metrics.ts`: `couplingChange`(差の記号と読み上げ)、`fileCouplings`(ファイルごとの、結合度の最大と、基準の最大)
- `src/web/ClassDiagram.tsx`、`MetricsPanel.tsx`、`metric-text.ts`、`style.css`: 箱のバッジの文字(差)、幅、色、説明の足し、読み上げの文、表の欄の差
- `test/`: ユニット、プロパティ、E2E(7 つのシナリオ)、フィクスチャ(`feature/coupling`)

## Technical Context

**Language/Version**: TypeScript 6、Node.js 26

**Primary Dependencies**: 変更なし

**Storage**: なし(constitution VI)

**Testing**: Vitest、fast-check、Playwright。対象は `test/fixtures/change-tree.ts`(`feature/coupling` を足す)

**Target Platform**: Linux のコンテナ、手元のブラウザ

**Project Type**: web-service

**Performance Goals**: 100 ファイルの変更で 3 秒以内(SC-003)。足す読み取りは、`git grep` 1 回(基準)と、最大 30 ファイル。変更したファイルの基準の中身は、読み直さない

**Constraints**: 読み取り専用、テストもツールも動かさない、HTML を解釈させない、中身をログとエラーに書かない

**Scale/Scope**: クラス 200、メソッド 20、変更のないファイルの探索 30 ファイルと 100 の名前(すべて、今のまま)

## 決め方の選択

| 案 | 判定 | 理由 |
| --- | --- | --- |
| 基準の結合度を、選んだブランチと同じ範囲(変更したファイルと 1 段の外部)で数える | **採用** | 差が、範囲の違いではなく、コードの変化を表す |
| 基準にも、選んだブランチの外部のクラスをそのまま使う | 退ける | 基準で、中身や場所、あるかどうかが違うことがある |
| 基準の結合度を、別の API にする | 退ける | クラス図の関係を、もう一度計算する。`baseCoupling` にすれば、同じ画面の 1 回の取得で足りる |
| 差を、サーバーが文字で返す | 退ける | 文字は、画面に置く(005 と同じ) |
| 差を、画面が `coupling` と `baseCoupling` から出す | **採用** | `diffOf`、`judge`(005)をそのまま使える |
| `git grep` を、ブランチ名と `merge-base` の 2 段で、core が呼ぶ | 退ける | コミットの ID が core に漏れる。ポートに、分かれたコミットで探す口を足す |
| ID のかわりに、名前だけで突き合わせる | 退ける | 同じ名前が別のファイルにあるとき、取り違える。文書は、ファイルと名前 |
| 基準の線も、API で返し、画面で数える | 退ける | 契約が大きくなる。数は、サーバーで数えれば、200 の省きの影響も受けない |

## Constitution Check

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I 読み取り専用 | 合格 | 足すのは、`git merge-base` と `git grep` と `git cat-file` の読み取りだけ。対象のコードは動かさない |
| II 中身と秘密 | 合格 | 探す名前は、識別子の形に限る(今の `lookupNames`)。鍵や文字でないファイルは、読まない。クラス名は、Preact が文字として入れる |
| III 指標 | 合格 | 基準が取れないときは、差を出さない(推測しない)。色だけに頼らない |
| IV テスト | 合格 | 数え込みは、ユニットとプロパティ。画面は、シナリオごとの E2E(7 個) |
| V 品質ゲート | 合格 | `docs/品質.md` の全ゲートを通す |
| VI シンプル | 合格 | 新しい依存も、保存も、API もない。項目 1 つと、ポートの口 1 つ |

設計後の再確認: 合格(変更なし)。

## Design Feedback

| Target | Section | Change | Design PR | Status |
| --- | --- | --- | --- | --- |
| `docs/API.md` | `GET /api/class-diagram`(`baseCoupling`)、「基準の結合度」 | クラスに `baseCoupling` を足し、数え方を書く | [#13](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/pull/13) | Open |
| `docs/設定.md` | None | 変更なし | None | None |
| `docs/技術スタック.md` | None | 変更なし | None | None |
| 製品の記述 | `docs/機能-結合度の変化.md`(新しい文書)、`docs/機能-指標.md`(「クラスの箱の結合度」の 1 文を、新しい文書を指す形に) | この機能の PR で出す。人の承認が要る | None(この PR) | 承認待ち |

## Project Structure

### Documentation (this feature)

```text
specs/006-coupling-change/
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
├── core/class-diagram.ts, class-diagram-service.ts, ports.ts
├── adapters/git.ts
└── web/ClassDiagram.tsx, metric-text.ts, style.css
test/
├── fixtures/change-tree.ts           # feature/coupling を足す
├── unit/ property/                   # 数え込み、サービス、git、サーバー
└── e2e-web/結合度の変化/              # シナリオごとの E2E
```

**Structure Decision**: 003〜005 の分け方に沿う。

## Complexity Tracking

違反なし。
