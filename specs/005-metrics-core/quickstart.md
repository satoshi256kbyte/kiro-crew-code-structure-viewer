# Quickstart: 指標

```bash
corepack pnpm install
corepack pnpm run build
TARGET_REPO=/path/to/repo corepack pnpm start
# 画面を開くと、変更ツリーの行に指標のバッジ、下にファイルの表、クラス図の箱に結合度が出る
curl 'http://127.0.0.1:8080/api/metrics?ref=feature/metrics'
```

レポートは、対象のリポジトリの決まったパスに置く(一覧は [docs/API.md](../../docs/API.md) の `GET /api/metrics`)。
例: `pytest --cov --cov-report=xml`(Python)、`npx vitest run --coverage --coverage.reporter=lcov`(TypeScript)。

E2E(この機能だけ): `corepack pnpm exec playwright test test/e2e-web/指標`
