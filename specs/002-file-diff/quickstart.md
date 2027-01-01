# Quickstart: 差分の表示

```bash
corepack pnpm install
corepack pnpm run build
TARGET_REPO=/path/to/repo corepack pnpm start
# 画面を開き、変更ツリーのファイルの名前を押す
curl 'http://127.0.0.1:8080/api/file-diff?path=src/app.ts'
curl 'http://127.0.0.1:8080/api/file-diff?path=src/app.ts&view=file'
```

E2E(この機能だけ): `corepack pnpm exec playwright test test/e2e-web/差分の表示`
