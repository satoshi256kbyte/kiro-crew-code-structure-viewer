# Quickstart: 指標の残り

```bash
corepack pnpm install
corepack pnpm run build
TARGET_REPO=/path/to/repo corepack pnpm start
# 対象のリポジトリに、jscpd-report.json、ruff.json、eslint-lint.json があれば、変更ツリーの行に、重複コード、リント、TODO のバッジが出る
curl 'http://127.0.0.1:8080/api/metrics?ref=feature/metrics-rest'
```

レポートの作り方は、画面の案内に出る(`npx jscpd . --reporters json --output reports` など)。

E2E(この機能だけ): `corepack pnpm exec playwright test test/e2e-web/指標の残り`
