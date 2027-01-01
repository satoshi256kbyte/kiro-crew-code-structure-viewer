# Implementation Plan: 差分の表示

**Branch**: `feat/002-file-diff` | **Date**: 2027-01-01 | **Spec**: [spec.md](spec.md)

**Input**: [spec.md](spec.md)、[docs/機能-差分の表示.md](../../docs/機能-差分の表示.md)

## Summary

変更ツリーのファイル 1 つの差分を、`git diff` の読み取りで取り、行の組(まとまり)にして、`GET /api/file-diff` と Preact の画面で出す。
差分と、ファイル全体は、同じ git の出力(前後の行を十分に付けたもの)から作る。

- `src/core/file-diff.ts`: git の差分の解析、差分とファイル全体のまとまりの作り方、パスの形の検査(git も、ファイルも読まない)
- `src/core/file-diff-service.ts`: ブランチを決め、パスが変更ツリーにあることを確かめ、出せない理由を決め、答えを組み立てる
- `src/core/change-tree-service.ts`: ブランチを決める処理を取り出して、2 つのサービスで使う
- `src/adapters/git.ts`: `GitPort.fileDiff` を足す。ファイルの中身を読むのは、`git diff` の出力だけ
- `src/server/app.ts`: `GET /api/file-diff`
- `src/web/`: ファイルを押す、差分の部品、出し方の切り替え

## Technical Context

**Language/Version**: TypeScript 6、Node.js 26

**Primary Dependencies**: 新しい依存はない(Hono、Preact、Vite は 001 で導入済み)

**Storage**: なし(そのつど git から読む。constitution VI)

**Testing**: Vitest、fast-check、Playwright。対象は、`test/fixtures/` の小さなリポジトリ(`feature/diff` のブランチを足す)

**Target Platform**: Linux のコンテナ、手元のブラウザ

**Project Type**: web-service(1 プロセスが、画面と API を出す)

**Performance Goals**: 5,000 行のファイルで、差分が出るまで 1 秒以内(SC-001)

**Constraints**: 読み取り専用、127.0.0.1 公開、HTML を解釈させない、リポジトリの外を読まない、秘密のファイルを読まない

**Scale/Scope**: 1 つのファイルを、1 度に開く

## Constitution Check

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I 読み取り専用 | 合格 | 足す git は `diff` だけ(`--no-ext-diff --no-textconv` で、外部コマンドを動かさない)。起動は `src/adapters/git.ts` のまま |
| II 中身と秘密 | 合格 | パスは、形の検査と、変更ツリーとの照合を通ったものだけを git に渡す(`--literal-pathspecs` と `--` のあと)。秘密と、文字でないファイルは、git を呼ばない(文字でないかは、`numstat` で分かる)。画面は Preact(文字として入れる)。エラーに中身を書かない |
| III 指標 | 対象外 | この機能は、指標を出さない |
| IV テスト | 合格 | 解析と、まとまりの作り方は、ユニットとプロパティ。画面は、シナリオごとの E2E(9 つ) |
| V 品質ゲート | 合格 | `docs/品質.md` の全ゲートを通す。しきい値は変えない |
| VI シンプル | 合格 | 新しい部品も、依存も、控えもない |

設計後の再確認: 合格(変更なし)。

## Design Feedback

| Target | Section | Change | Design PR | Status |
| --- | --- | --- | --- | --- |
| `docs/API.md` | `GET /api/file-diff`(新しい節) | 契約を足す。クエリ(`path`、`ref`、`view`)、答え、エラー | [#5](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/pull/5) | Open |
| `docs/設定.md` | None | 環境変数の変更は、ない | None | None |
| 製品の記述 | `docs/機能-差分の表示.md` | 新しい文書。この機能の PR で出す。人の承認が要る | None(この PR) | 承認待ち |

## Project Structure

### Documentation (this feature)

```text
specs/002-file-diff/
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
├── core/
│   ├── file-diff.ts              # 差分の解析、まとまり、パスの検査
│   ├── file-diff-service.ts      # API の答えの組み立て
│   ├── change-tree-service.ts    # ブランチを決める処理を取り出す
│   └── ports.ts                  # GitPort に fileDiff を足す
├── adapters/git.ts               # fileDiff の実装
├── server/app.ts                 # GET /api/file-diff
└── web/
    ├── ChangeTree.tsx            # ファイルを押せるようにする、開いたファイルの状態
    ├── FileDiff.tsx              # 差分の部品
    └── style.css
test/
├── fixtures/change-tree.ts       # feature/diff と、src/long.txt を足す
├── unit/ property/               # 解析、まとまり、サービス、アダプター、サーバー
└── e2e-web/差分の表示/           # シナリオごとの E2E
```

**Structure Decision**: 001 の `src/core`、`src/adapters`、`src/server`、`src/web` の分け方に沿う。

## Complexity Tracking

違反なし。
