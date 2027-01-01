# Quickstart: 変更ツリー

```bash
pnpm run build
TARGET_REPO=/path/to/repo pnpm start
# http://127.0.0.1:8080 を開く(PORT、BIND_HOST は、既存の設定)
```

- ブランチは、画面の選択肢から選ぶ。URL に `?branch=<名前>` を付けても、選べる。
- E2E: `pnpm run build && pnpm exec playwright test test/e2e-web/変更ツリー`
