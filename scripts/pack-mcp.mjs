// 束(dist/sabun-miru-mcp.mjs)を、npm のパッケージの形(.tgz)にする: dist/sabun-miru-mcp-<版>.tgz。公開はしない。
// 先に `node scripts/build-mcp.mjs` を動かす。版は、環境変数 MCP_VERSION、なければ package.json の版。
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";

const root = JSON.parse(await readFile("package.json", "utf8"));
const version = process.env.MCP_VERSION ?? root.version;
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version))
  throw new Error(`版の形が正しくありません: ${version}`);

const dir = "dist/package";
await rm(dir, { recursive: true, force: true });
await mkdir(dir, { recursive: true });
await copyFile("dist/sabun-miru-mcp.mjs", `${dir}/sabun-miru-mcp.mjs`);
await writeFile(
  `${dir}/package.json`,
  `${JSON.stringify(
    {
      name: "@satoshi256kbyte/sabun-miru-mcp",
      version,
      description:
        "Sabun-miru: Git リポジトリの、基準ブランチとの差を見る MCP サーバー(MCP Apps の画面つき。読み取り専用)",
      license: "UNLICENSED",
      repository: {
        type: "git",
        url: "git+https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer.git",
      },
      type: "module",
      bin: { "sabun-miru-mcp": "sabun-miru-mcp.mjs" },
      files: ["sabun-miru-mcp.mjs", "README.md"],
      engines: { node: ">=20" },
      publishConfig: { access: "public", provenance: true },
    },
    null,
    2,
  )}\n`,
);
await writeFile(
  `${dir}/README.md`,
  [
    "# Sabun-miru MCP サーバー",
    "",
    "Kiro Crew などの MCP クライアントから、Git リポジトリ(作業ツリーでもよい)の、基準ブランチとの差を見る画面を開きます。",
    "読み取り専用です。ネットワークは使いません。Node.js 20 以上が要ります。",
    "",
    "登録の手順: https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/blob/main/docs/Kiro-Crewへの登録.md",
    "",
  ].join("\n"),
);
execFileSync("npm", ["pack", "--pack-destination", "..", "--silent"], {
  cwd: dir,
  stdio: "inherit",
});
console.log(`packed: dist/satoshi256kbyte-sabun-miru-mcp-${version}.tgz`);
