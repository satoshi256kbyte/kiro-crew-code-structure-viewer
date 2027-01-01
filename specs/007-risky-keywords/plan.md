# Implementation Plan: 注意キーワード

**Branch**: `feat/007-risky-keywords` | **Date**: 2027-01-01 | **Spec**: [spec.md](spec.md)

**Input**: [spec.md](spec.md)、[docs/機能-注意キーワード.md](../../docs/機能-注意キーワード.md)、[指標の plan](../005-metrics-core/plan.md)

## Summary

変更したファイル(Python、TypeScript)の文字から、決まった一覧のキーワードを数え、基準から分かれたところとの増減を、新しい `GET /api/keywords` で返す。
画面は、変更ツリーの行の末尾にバッジを出し、ツリーの下に、ブランチ全体のまとめを出す。危険度の順の上位だけを出し、省略を示し、展開できる。
新しい依存はない。指標(005)、結合度の変化(006)のコードは変えない(新しいモジュールを足し、変更ツリーの行と、サーバーの入口に、最小の接続だけを足す)。

- `src/core/keyword-catalog.ts`: 分類(危険度の順)と、キーワードの一覧(名前、分類、言語ごとの当たる書き方。並びが危険度の順)。データだけ
- `src/core/keywords.ts`: 数える(`countKeywords`)、増減の文字(`formatChange`)、色(`toneOf`)、上位の選び方(`pickTop`)、合計(`sumCounts`)。純粋な関数
- `src/core/map-limit.ts`: 同時に動かす数を絞る小さな関数(クラス図のものと同じ。006 と触れ合わないよう、別のファイルに置く。まとめるのは、あとの片付け)
- `src/core/keywords-service.ts`: `loadKeywords`(ブランチの決定、変更したファイルの絞り込み、基準と選んだブランチの読み取り、集計、上限)
- `src/server/app.ts`: `GET /api/keywords`(既存のルートに 1 つ足す。`GitPort` だけを使う)
- `src/web/KeywordBadges.tsx`(行のバッジと、省略の押しボタン)、`KeywordSummary.tsx`(まとめ)、`keyword-text.ts`(分類の名前と説明の文)、
  `ChangeTree.tsx`(行の末尾に足す。読み込みは `useApi`)、`style.css`(色と、省略のボタン)

## Technical Context

**Language/Version**: TypeScript 6、Node.js 26

**Primary Dependencies**: 変更なし

**Storage**: なし(constitution VI)。展開の状態は、画面の一時の状態で、どこにも書かない

**Testing**: Vitest、fast-check、Playwright。対象は `test/fixtures/change-tree.ts` の小さなリポジトリ
(`feature/keywords`、`feature/nokeywords` を足す)

**Target Platform**: Linux のコンテナ、手元のブラウザ

**Project Type**: web-service

**Performance Goals**: 100 ファイルの変更で 3 秒以内(SC-003、FR-013)。ファイルは、8 並列で、基準と先頭を読む。正規表現は、入れ子の繰り返しを使わない

**Constraints**: 読み取り専用、対象のコードを動かさない、HTML を解釈させない、当たった文字を外に出さない

**Scale/Scope**: 変更したファイル 300 まで(`notes.truncated`)。1 ファイル 1 MB まで

## 決め方の選択

| 案 | 判定 | 理由 |
| --- | --- | --- |
| 正規表現で、文字全体から数える | **採用** | 依頼の「検索して数える」のとおり。依存が要らず、言語を足すのが、一覧の 1 行 |
| 構文の読み取りで、コメントと文字列を除く | 退ける | 範囲が大きい。誤検出の限りを文書に書いて、あとの改善の候補にする |
| `git grep` で数える | 退ける | 基準と先頭で、外部コマンドが増える。版で書き方が違う。`git.ts` の口を増やす |
| 基準と先頭を、`GitPort` の既存の口で読む | **採用** | 新しい口が要らない。クラス図と同じ読み方。006 の変更と、ぶつからない |
| 作業中のフォルダーも読む | 退ける | 変更ツリーに出ない変更を、数えてしまう。`WorkTreePort` に頼ると、指標の機能と結びつく |
| 危険度の順を、数字の重みで持つ | 退ける | 一覧の並びで、順位が決まる。数字が要らず、足す位置が、そのまま危険度になる |
| 順を、利用者が変えられる設定 | 退ける | この機能の外(YAGNI)。設定の置き場も要る(constitution VI) |
| 色を、数の目安(多い、少ない)で決める | 退ける | 危険な書き方に「良い数」がない。依頼は、増減の色 |
| 上位の上限を、API が決めて返す | 退ける | 画面の都合を、API の契約にしない。API は全部返し、画面が上限を決める |
| 説明の文を、サーバーが返す | 退ける | 文字が API の契約になる。画面の文は、画面に置く(指標と同じ) |
| まとめを、画面が、行の数から足す | 退ける | 危険度の順と、合計の決まりが、2 か所に割れる。サーバーの `summary` を使う |
| 展開の状態を、ブラウザに覚える | 退ける | 依頼は、見るための操作で、覚える価値が低い。書き込み先を増やさない |
| 読めない、大きすぎるファイルを、黙って除く | 退ける | 省略に気づけない。`notes.unreadableFiles` で出す |
| 一覧を、外部の JSON に置く | 退ける | 読み込みと検証が要る。`.ts` のデータにすれば、型で守れ、`check:read-only` を通る形にできる |

## 言語とキーワードを足す形(FR-010)

- 言語を足す: `keyword-catalog.ts` の、言語の名前の型と、`patterns` の言語を足し、`metric-catalog.ts` の `EXTENSIONS`(拡張子から言語)に足す。
  ほかのコードは、一覧を見て動くので、変えない。
- キーワードを足す: `ENTRIES` の、分類の中の、危険度にふさわしい位置に、1 項目足す。分類を足す: `CATEGORIES` に足し、`keyword-text.ts` に、名前と説明を足す。

## Constitution Check

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I 読み取り専用 | 合格 | 外部コマンドは、既存の `GitPort`(`cat-file`、`merge-base`)だけ。新しい起動も、書き込みもない。一覧は、データで、`check:read-only` を通る |
| II 中身と秘密 | 合格 | 鍵や認証情報のファイルは、読まない。当たった文字は、返さず、書かない(数と名前だけ)。ファイル名とキーワードの名前は、Preact が文字として入れる。1 MB と 300 の上限 |
| III 指標 | 対象外 | 外部のレポートを読む指標ではない(このキーワードは、数えるだけで、取れないものがない) |
| IV テスト | 合格 | 数え方、増減、上位の選び方、サービスは、ユニットとプロパティ。画面は、シナリオごとの E2E(8 個) |
| V 品質ゲート | 合格 | `docs/品質.md` の全ゲートを通す。しきい値は変えない |
| VI シンプル | 合格 | 新しい依存も、控えも、サーバー側の保存もない |

設計後の再確認: 合格(変更なし)。

## Design Feedback

| Target | Section | Change | Design PR | Status |
| --- | --- | --- | --- | --- |
| `docs/API.md` | `GET /api/keywords`(新規)、「決めたこと」 | 注意キーワードの API と、分類とキーワードの一覧を足す | [#14](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/pull/14) | Open |
| `docs/設定.md` | None | 変更なし(環境変数も、ブラウザに覚えるものもない) | None | None |
| `docs/技術スタック.md` | None | 変更なし(新しい依存はない) | None | None |
| 製品の記述 | `docs/機能-注意キーワード.md`(新しい文書) | この機能の PR で出す。人の承認が要る | None(この PR) | 承認待ち |

## Project Structure

### Documentation (this feature)

```text
specs/007-risky-keywords/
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
├── core/keyword-catalog.ts, keywords.ts, keywords-service.ts, map-limit.ts
├── server/app.ts
└── web/KeywordBadges.tsx, KeywordSummary.tsx, keyword-text.ts, ChangeTree.tsx, style.css
test/
├── fixtures/change-tree.ts          # feature/keywords ほかを足す
├── unit/ property/                  # 数え方、増減、上位、サービス、サーバー
└── e2e-web/注意キーワード/          # シナリオごとの E2E
```

**Structure Decision**: 001〜005 の分け方に沿う(`core` は純粋、`web` は画面)。

## Complexity Tracking

違反なし。

## 006(結合度の変化)との関係

006 は、指標の仕組み、クラス図、`ChangeTree.tsx`、`test/fixtures/change-tree.ts` に触れうる。この機能は、`ChangeTree.tsx`、`app.ts`、`style.css`、フィクスチャに、
末尾への追加だけを足す。006 が先にマージされたら、`main` に追いつかせ(rebase)、衝突は、両方を残す形で直す。
