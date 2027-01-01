// E2E 用の起動。小さなリポジトリを作り、それを対象にして、ビルドしたサーバーを起動する。
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildChangeTreeRepo } from "../fixtures/change-tree.ts";

const dir = mkdtempSync(join(tmpdir(), "rsv-e2e-"));
process.on("exit", () => {
  rmSync(dir, { recursive: true, force: true });
});
const repo = join(dir, "sample");
buildChangeTreeRepo(repo);
process.env["TARGET_REPO"] = repo;
const server = new URL("../../dist/server.mjs", import.meta.url).href;
await import(server);
