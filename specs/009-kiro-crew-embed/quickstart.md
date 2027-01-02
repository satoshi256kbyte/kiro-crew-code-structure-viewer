# Quickstart: Kiro Crew への組み込み

1. `pnpm install --frozen-lockfile && pnpm run build`(`dist/mcp.mjs` ができる)
2. 手で確かめる(標準入出力):

   ```bash
   printf '%s\n' \
     '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},
     "clientInfo":{"name":"t","version":"0"}}}' \
     '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
     '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"open_sabun_miru",
     "arguments":{"repoPath":"/abs/path/to/repo"}}}' \
     | SABUN_MIRU_ALLOWED_ROOTS=/abs/path/to node dist/mcp.mjs
   ```

3. Kiro Crew への登録は [docs/Kiro-Crewへの登録.md](../../docs/Kiro-Crewへの登録.md)。
4. E2E(この機能だけ): `pnpm run build && pnpm exec playwright test test/e2e-web/Kiro\ Crewへの組み込み`
