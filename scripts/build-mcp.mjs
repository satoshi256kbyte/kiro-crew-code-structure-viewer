// MCP サーバーの束を作る: dist/sabun-miru-mcp.mjs(画面、tree-sitter 本体、文法の wasm を含む 1 ファイル。実行時の依存なし)。
// 手順: 1. 画面の入口を、1 つの JS と CSS にまとめる。 2. それを、サーバーの束に、文字として埋め込む。
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const { version } = JSON.parse(await readFile("package.json", "utf8"));

const web = await build({
  entryPoints: ["src/web/embed.tsx"],
  bundle: true,
  minify: true,
  format: "iife",
  target: "es2022",
  jsx: "automatic",
  jsxImportSource: "preact",
  outdir: "dist/embed",
  write: false,
  legalComments: "none",
});
const script = web.outputFiles.find((f) => f.path.endsWith(".js"));
const style = web.outputFiles.find((f) => f.path.endsWith(".css"));
if (script === undefined || style === undefined) throw new Error("画面の束ができませんでした");
await mkdir("dist/embed", { recursive: true });
await writeFile("dist/embed/app.txt", script.text);
await writeFile("dist/embed/style.txt", style.text);

await build({
  entryPoints: ["src/mcp/index.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  // 確かめた最低の版は Node 20(docs/技術スタック.md)
  target: "node20",
  loader: { ".wasm": "binary", ".txt": "text" },
  define: { __VERSION__: JSON.stringify(process.env.MCP_VERSION ?? version) },
  banner: {
    js: [
      "#!/usr/bin/env node",
      'import { createRequire as __createRequire } from "node:module";',
      "const require = __createRequire(import.meta.url);",
    ].join("\n"),
  },
  legalComments: "none",
  outfile: "dist/sabun-miru-mcp.mjs",
});
