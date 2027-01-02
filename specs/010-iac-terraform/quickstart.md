# Quickstart: IaC の構成図

1. `pnpm install --frozen-lockfile && pnpm run build`
2. サーバーを起動する(読み取り専用。対象は、Terraform のあるリポジトリ)

   ```bash
   TARGET_REPO=/abs/path/to/repo PORT=8080 BIND_HOST=127.0.0.1 node dist/server.mjs
   ```

3. `http://127.0.0.1:8080/` を開き、ブランチを選び、「構成図」のタブを押す。
4. API を直接見る: `curl 'http://127.0.0.1:8080/api/iac-diagram?ref=feature/iac'`
5. E2E(この機能だけ): `pnpm exec playwright test test/e2e-web/IaCの構成図`
