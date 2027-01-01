# Implementation Plan: クラス図

**Branch**: `feat/003-class-diagram` | **Date**: 2027-01-01 | **Spec**: [spec.md](spec.md)

**Input**: [spec.md](spec.md)、[docs/機能-クラス図.md](../../docs/機能-クラス図.md)

## Summary

選んだブランチの、変更したファイルを、tree-sitter で読んでクラスを取り、基準ブランチから分かれたところの中身と突き合わせて状態
(追加、更新、削除、変更なし)を決める。クラスの関係(継承、利用)は、名前の一致で決め、`GET /api/class-diagram` と、
Preact の画面(SVG の図と「図の見方」)で出す。対象のコードは動かさず、ファイルの文字を読むだけ。

- `src/core/class-diagram.ts`: クラスの状態の決め方、関係の決め方、200 クラスの切り(git も、tree-sitter も、ファイルも読まない)
- `src/core/class-diagram-service.ts`: ブランチを決め、変更したファイルを読み、変更のないファイルを探し、答えを組み立てる
- `src/core/ports.ts`: `GitPort` にファイルを読む口と、検索の口を足す。`ClassParserPort`(言語と、クラスの取り出し)を足す
- `src/adapters/git.ts`: `git show`、`git merge-base`、`git grep`(読み取りだけ)
- `src/adapters/class-parser.ts`: web-tree-sitter と、言語の定義(Python、TypeScript)
- `src/server/app.ts`、`main.ts`: `GET /api/class-diagram`、パーサーを渡す
- `src/web/`: 「クラス図」の欄、層ごとの配置、SVG の図、「図の見方」

## Technical Context

**Language/Version**: TypeScript 6、Node.js 26

**Primary Dependencies**: 新しい依存が 3 つ(下の「解析の道具の選び方」): `web-tree-sitter` 0.27.3、`tree-sitter-python` 0.25.0、
`tree-sitter-typescript` 0.23.2。OSV-Scanner(SCA)で、脆弱性のないことを確かめる。

**Storage**: なし(そのつど git から読む。constitution VI)

**Testing**: Vitest、fast-check、Playwright。対象は、`test/fixtures/` の小さなリポジトリ(`feature/classes` のブランチを足す)。
アダプターのテストは、本物の文法(wasm)で動かす。

**Target Platform**: Linux のコンテナ、手元のブラウザ

**Project Type**: web-service(1 プロセスが、画面と API を出す)

**Performance Goals**: 100 ファイルの変更で、図が出るまで 3 秒以内(SC-001)

**Constraints**: 読み取り専用、対象のコードを動かさない、127.0.0.1 公開、HTML を解釈させない、リポジトリの外を読まない、秘密のファイルを読まない

**Scale/Scope**: クラス 200、変更のないファイルを読む数 30、1 ファイル 1 MB まで

## 解析の道具の選び方

| 案 | 判定 | 理由 |
| --- | --- | --- |
| `web-tree-sitter` と、言語ごとの文法のパッケージ(`tree-sitter-python`、`tree-sitter-typescript`)の wasm | **採用** | constitution と `docs/技術スタック.md` の「tree-sitter」に合う。ネイティブのビルドが要らない。文法は、言語ごとに足せる。文法のパッケージは、公式のもの |
| `tree-sitter`(ネイティブのバインディング) | 退ける | C++ のビルドの道具がコンテナに要る。`node-gyp` の実行が、依存の安全の点で重い |
| `tree-sitter-wasms`(文法をまとめた wasm のパッケージ) | 退ける | 51 MB。要らない言語まで含む。最後の更新が古い(0.1.13) |
| `@vscode/tree-sitter-wasm` | 退ける | 文法の版が、`web-tree-sitter` の版とそろわない恐れがある。言語ごとに足す作りが、見えにくい |
| 言語ごとの正規表現 | 退ける | 入れ子、デコレーター、ジェネリクスで壊れる |

- 文法のパッケージは、ネイティブのビルドの手順(`node-gyp-build`)を持つ。`pnpm-workspace.yaml` の `allowBuilds` に `false` で書き、動かさない。
- wasm は、Node.js の `createRequire` で、パッケージの中から探す。実行のイメージには、本番の `node_modules` を持ち込む(Dockerfile)。
  `web-tree-sitter` は、esbuild の束に入れず、外に置く。
- 言語の定義(`src/adapters/class-parser.ts`): 拡張子、文法の wasm、クラスの種類の名前、名前、親、メソッド、参照の読み方。
  言語を足すときは、定義を 1 つ足し、文法のパッケージを足す。
- クラスの「文字の違い」(更新の判定)は、クラスの文字の SHA-256 で比べる(ソースを、答えに含めないため)。

## Constitution Check

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I 読み取り専用 | 合格 | 足す git は `show`、`merge-base`、`grep` だけ。起動は `src/adapters/git.ts` のまま。対象のコードは、文字として読むだけで、動かさない。wasm が読むのは、渡した文字だけ |
| II 中身と秘密 | 合格 | 読むパスは、変更ツリーか、`git grep` が返した、リポジトリの中のパス。秘密と、文字でないファイルは、読まない(`git show` を呼ばない)。`git grep` の検索語は、識別子の形だけ。画面は Preact(文字として入れる)。エラーに中身を書かない |
| III 指標 | 対象外 | この機能は、指標を出さない |
| IV テスト | 合格 | 状態の決め方と関係は、ユニットとプロパティ。パーサーは、本物の文法で。画面は、シナリオごとの E2E(10 個) |
| V 品質ゲート | 合格 | `docs/品質.md` の全ゲートを通す。しきい値は変えない。新しい依存は、SCA を通す |
| VI シンプル | 合格 | 図は、自前の SVG で描く(図の依存を足さない)。控えも、データベースもない |

設計後の再確認: 合格(変更なし)。

## Design Feedback

| Target | Section | Change | Design PR | Status |
| --- | --- | --- | --- | --- |
| `docs/API.md` | `GET /api/class-diagram`(新しい節) | 契約を足す。クエリ(`ref`)、答え、エラー | [#7](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/pull/7) | Open |
| `docs/技術スタック.md` | ソースの解析 | tree-sitter の版、wasm の文法、言語の足し方、退けた案 | [#7](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/pull/7) | Open |
| `docs/設定.md` | None | 環境変数の変更は、ない | None | None |
| 製品の記述 | `docs/機能-クラス図.md` | 新しい文書。この機能の PR で出す。人の承認が要る | None(この PR) | 承認待ち |

## Project Structure

### Documentation (this feature)

```text
specs/003-class-diagram/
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
│   ├── class-diagram.ts          # 状態、関係、切り
│   ├── class-diagram-service.ts  # API の答えの組み立て
│   └── ports.ts                  # GitPort と ClassParserPort
├── adapters/
│   ├── git.ts                    # readBranchFile、readBaseFile、findClassFiles
│   └── class-parser.ts           # web-tree-sitter、言語の定義
├── server/app.ts, main.ts        # GET /api/class-diagram
└── web/
    ├── ClassDiagram.tsx          # 欄、SVG の図、図の見方
    ├── class-diagram-layout.ts   # 層ごとの配置
    ├── ChangeTree.tsx            # 欄を足す
    └── style.css
test/
├── fixtures/change-tree.ts       # feature/classes を足す
├── unit/ property/               # 状態、関係、サービス、アダプター、パーサー、配置、サーバー
└── e2e-web/クラス図/             # シナリオごとの E2E
```

**Structure Decision**: 001、002 の `src/core`、`src/adapters`、`src/server`、`src/web` の分け方に沿う。

## Complexity Tracking

違反なし。
