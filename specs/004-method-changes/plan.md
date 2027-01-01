# Implementation Plan: メソッドの変更表示

**Branch**: `feat/004-method-changes` | **Date**: 2027-01-01 | **Spec**: [spec.md](spec.md)

**Input**: [spec.md](spec.md)、[docs/機能-メソッドの変更表示.md](../../docs/機能-メソッドの変更表示.md)、[クラス図の plan](../003-class-diagram/plan.md)

## Summary

クラス図の、クラスごとの突き合わせに、メソッドの突き合わせを足す。パーサーは、メソッドの名前と、メソッドの文字の SHA-256 を返す。
「更新」のクラスだけ、前と後のメソッドを、名前(同じ名前は同じ番目)で突き合わせ、追加、更新、削除、変更なしを決める。
`GET /api/class-diagram` の `methods` は `{ name, status }` の配列になる。画面は、名前の左に印を出し、「図の見方」に 5 つ目を足す。
新しい依存も、新しい API も、設定の変更もない。

- `src/core/ports.ts`: `ParsedClass.methods` を `ParsedMethod { name, digest }` の配列にする
- `src/adapters/class-parser.ts`: 言語の定義の `methodsOf` が、名前と文字の SHA-256 を返す(メソッドの節の文字。Python は、デコレーターを含む)
- `src/core/class-diagram.ts`: `Entry` が前のクラス(`before`)を持つ。`diffMethods`(突き合わせと並び)と、20 の切りを足す
- `src/core/class-diagram-service.ts`: `classStates` の結果に、前のクラスを通す(変更は小さい)
- `src/web/ClassDiagram.tsx`、`class-diagram-layout.ts`、`style.css`: 印、「図の見方」の 5 項目目、各印の説明

## Technical Context

**Language/Version**: TypeScript 6、Node.js 26

**Primary Dependencies**: 変更なし

**Storage**: なし(constitution VI)

**Testing**: Vitest、fast-check、Playwright。対象は `test/fixtures/change-tree.ts` の小さなリポジトリ(`feature/methods` のブランチを足す)。
パーサーは、本物の文法で確かめる

**Target Platform**: Linux のコンテナ、手元のブラウザ

**Project Type**: web-service

**Performance Goals**: クラス図の SC-001(100 ファイルで 3 秒以内)を、守る。メソッドの突き合わせは、名前ごとの表で行い、クラス 1 つに線形

**Constraints**: 読み取り専用、対象のコードを動かさない、HTML を解釈させない、メソッドの文字を答えに含めない

**Scale/Scope**: メソッドは、箱ごとに 20 まで(変更したものを先に)。クラスは 200

## 決め方の選択

| 案 | 判定 | 理由 |
| --- | --- | --- |
| メソッドの文字の SHA-256 で比べる | **採用** | クラスの更新の決め方と同じ。ソースを答えに含めない(FR-010) |
| メソッドの文字を答えに含めて、画面で比べる | 退ける | 答えが大きくなる。中身が API に出る(constitution II の趣旨に反する) |
| 名前を変えたメソッドを、中身の近さで変名とみなす | 退ける | 推定の誤りが出る。クラス、変更ツリーの扱いと合わない |
| 追加、削除のクラスのメソッドにも印を付ける | 退ける | 印が増えて、見分けたい変更が埋もれる |
| 印を、色だけにする | 退ける | 色の見分けにくい人に読めない |

## Constitution Check

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I 読み取り専用 | 合格 | 新しい git の呼び出しはない。読むのは、クラス図がすでに読んでいる、前と後のファイルの文字だけ |
| II 中身と秘密 | 合格 | メソッドの文字は、SHA-256 にして、答えに出さない。名前は Preact が文字として入れる。秘密のファイルは読まない(クラス図のまま) |
| III 指標 | 対象外 | 指標を出さない |
| IV テスト | 合格 | 突き合わせは、ユニットとプロパティ。パーサーは、本物の文法で。画面は、シナリオごとの E2E(7 個) |
| V 品質ゲート | 合格 | `docs/品質.md` の全ゲートを通す。しきい値は変えない |
| VI シンプル | 合格 | 新しい依存も、控えもない。クラスの突き合わせの仕組みに、メソッドを足す |

設計後の再確認: 合格(変更なし)。

## Design Feedback

| Target | Section | Change | Design PR | Status |
| --- | --- | --- | --- | --- |
| `docs/API.md` | `GET /api/class-diagram`(`methods`、「メソッドの状態」) | `methods` を `{ name, status }` の配列にし、決め方を足す | [#9](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/pull/9) | Open |
| `docs/技術スタック.md` | None | 変更なし(新しい依存はない) | None | None |
| `docs/設定.md` | None | 環境変数の変更は、ない | None | None |
| 製品の記述 | `docs/機能-メソッドの変更表示.md`(新しい文書)、`docs/機能-クラス図.md`(「4 つ」と「20 まで」に、指し示す文を足す) | この機能の PR で出す。人の承認が要る | None(この PR) | 承認待ち |

## Project Structure

### Documentation (this feature)

```text
specs/004-method-changes/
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
├── core/ports.ts, class-diagram.ts, class-diagram-service.ts
├── adapters/class-parser.ts
└── web/ClassDiagram.tsx, class-diagram-layout.ts, style.css
test/
├── fixtures/change-tree.ts          # feature/methods を足す
├── unit/ property/                  # 突き合わせ、パーサー、サービス、サーバー
└── e2e-web/メソッドの変更表示/       # シナリオごとの E2E
```

**Structure Decision**: 003 の分け方に沿う。新しいファイルは、テストだけ。

## Complexity Tracking

違反なし。
