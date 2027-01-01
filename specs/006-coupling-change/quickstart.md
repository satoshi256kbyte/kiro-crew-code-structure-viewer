# Quickstart: 結合度の変化

```bash
corepack pnpm install
corepack pnpm run build
TARGET_REPO=/path/to/repo corepack pnpm start
# クラス図の箱の結合度に、基準からの差(結合度 7 ▲2)が出る
curl 'http://127.0.0.1:8080/api/class-diagram?ref=feature/coupling'
```

E2E(この機能だけ): `corepack pnpm exec playwright test test/e2e-web/結合度の変化`
