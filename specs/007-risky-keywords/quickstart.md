# Quickstart: 注意キーワード

```bash
corepack pnpm install
corepack pnpm run build
TARGET_REPO=/path/to/repo corepack pnpm start
# 画面を開くと、変更ツリーの行に `subprocess 3 ▲1` のようなバッジ、下にブランチ全体のまとめが出る
curl 'http://127.0.0.1:8080/api/keywords?ref=feature/keywords'
```

分類とキーワードの一覧は、`src/core/keyword-catalog.ts`。危険度の順は、一覧の並び。

E2E(この機能だけ): `corepack pnpm exec playwright test test/e2e-web/注意キーワード`
