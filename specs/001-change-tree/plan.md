# Implementation Plan: 変更ツリー

**Branch**: `feat/001-change-tree` | **Date**: 2027-01-01 | **Spec**: [spec.md](spec.md)

**Input**: [spec.md](spec.md)、[docs/機能-変更ツリー.md](../../docs/機能-変更ツリー.md)

## Summary

対象のリポジトリ(環境変数 `TARGET_REPO`)の、ブランチの一覧と、基準ブランチとの差を、git の読み取りのコマンドで読み、
追加・更新・削除のツリーにして、JSON の API と Preact の画面で出す。

- `src/core/`: git の出力の解析、ツリーの組み立て、基準ブランチの決め方、秘密のファイルの判定、全体の組み立て(git は、口(`GitPort`)越し)
- `src/adapters/git.ts`: `GitPort` の実装。git の起動は、ここだけ(constitution I)
- `src/server/`: `GET /api/change-tree` と、画面のファイルの配信
- `src/web/`: Preact の画面(Vite でビルド)

## Technical Context

**Language/Version**: TypeScript 6、Node.js 26

**Primary Dependencies**: Hono(既存)、Preact と Vite(新規。`docs/技術スタック.md` で決め済み。どちらもビルド時だけ)

**Storage**: なし(そのつど git から読む。constitution VI)

**Testing**: Vitest、fast-check、Playwright(`docs/品質.md`)。対象は、`test/fixtures/` で作る小さなリポジトリ

**Target Platform**: Linux のコンテナ、手元のブラウザ

**Project Type**: web-service(1 プロセスが、画面と API を出す)

**Performance Goals**: 1,000 ファイルの変更で、3 秒以内(SC-001)

**Constraints**: 読み取り専用、127.0.0.1 公開、HTML を解釈させない

**Scale/Scope**: 1 つのリポジトリ、1 画面

## Constitution Check

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I 読み取り専用 | 合格 | git は `for-each-ref`、`symbolic-ref`、`diff` だけ。起動は `src/adapters/git.ts` に集め、`check:read-only` で守る |
| II 中身と秘密 | 合格 | ブランチ名は一覧と照合してから渡す。パスは git が返した名前だけ。秘密のファイルは行数も出さない。画面は Preact(文字として入れる)。エラーに中身を書かない |
| III 指標 | 対象外 | この機能は、指標を出さない |
| IV テスト | 合格 | 解析と組み立ては、ユニットとプロパティ。画面は、シナリオごとの E2E |
| V 品質ゲート | 合格 | `docs/品質.md` の全ゲートを通す。カバレッジは、`src/adapters/**` を対象に足す(しきい値は、表のとおり) |
| VI シンプル | 合格 | 1 プロセス、データベースなし。Preact と Vite は、決め済み |

設計後の再確認: 合格(変更なし)。

## Design Feedback

| Target | Section | Change | Design PR | Status |
| --- | --- | --- | --- | --- |
| None | None | 基本設計書、製品の記述、constitution を変える内容は、出なかった | None | None |

## Project Structure

### Documentation (this feature)

```text
specs/001-change-tree/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/api.md
├── checklists/
└── tasks.md
```

### Source Code (repository root)

```text
src/
├── core/
│   ├── config.ts            # TARGET_REPO、WEB_ROOT を足す
│   ├── change-tree.ts       # 解析、ツリー、秘密の判定、基準ブランチ
│   ├── change-tree-service.ts # GitPort を使って、API の答えを組み立てる
│   └── ports.ts             # GitPort
├── adapters/
│   └── git.ts               # GitPort の実装(git の起動はここだけ)
├── server/
│   ├── app.ts               # /api/change-tree、画面の配信
│   └── main.ts              # 配線
└── web/                     # Preact の画面
    ├── index.html
    ├── main.tsx
    ├── ChangeTree.tsx
    └── style.css
test/
├── fixtures/change-tree.ts  # 小さなリポジトリを作る
├── unit/ property/          # 解析、ツリー、サービス、アダプター、サーバー
└── e2e-web/変更ツリー/      # シナリオごとの E2E
```

**Structure Decision**: 既存の `src/core`、`src/adapters`、`src/server` の分け方に沿う。画面は `src/web` に置く。

## Complexity Tracking

違反なし。
