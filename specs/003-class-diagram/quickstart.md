# Quickstart: クラス図

```bash
corepack pnpm install
corepack pnpm run build
TARGET_REPO=/path/to/repo corepack pnpm start
# 画面を開くと、変更ツリーの下に「クラス図」が出る
curl 'http://127.0.0.1:8080/api/class-diagram'
curl 'http://127.0.0.1:8080/api/class-diagram?ref=feature/classes'
```

E2E(この機能だけ): `corepack pnpm exec playwright test test/e2e-web/クラス図`
