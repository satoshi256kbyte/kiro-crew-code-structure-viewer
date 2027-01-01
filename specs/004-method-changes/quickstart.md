# Quickstart: メソッドの変更表示

```bash
corepack pnpm install
corepack pnpm run build
TARGET_REPO=/path/to/repo corepack pnpm start
# 画面を開くと、クラス図の箱の中で、更新したクラスのメソッドに印が付く
curl 'http://127.0.0.1:8080/api/class-diagram?ref=feature/methods'
```

E2E(この機能だけ): `corepack pnpm exec playwright test test/e2e-web/メソッドの変更表示`
