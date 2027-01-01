// Kiro Crew の App を、`kirocrew app install <フォルダー>` にそのまま渡せる形で、dist-app/sabun-miru に作る。
// 中身: app.json、ui/index.mjs(右パネルのタブと、App のページ。React はダッシュボードのものを使い、Preact を束に含む)、
// backend/sabun-miru-app.mjs(バックエンド。wasm を含む 1 ファイル。実行時の依存なし)、README.md。
// package.json も node_modules も置かない(ゲートウェイが、起動のときに npm install をしないように。App Kit manifest-reference「backend」)。
import { build } from "esbuild";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";

const { version } = JSON.parse(await readFile("package.json", "utf8"));
const out = "dist-app/sabun-miru";
await rm("dist-app", { recursive: true, force: true });
await mkdir(`${out}/ui`, { recursive: true });
await mkdir(`${out}/backend`, { recursive: true });

/** `?inline` の CSS を、文字として読む。 */
const inlineCss = {
  name: "inline-css",
  setup(b) {
    b.onResolve({ filter: /\.css\?inline$/ }, (args) => ({
      path: new URL(args.path.replace(/\?inline$/, ""), `file://${args.resolveDir}/`).pathname,
      namespace: "inline-css",
    }));
    b.onLoad({ filter: /.*/, namespace: "inline-css" }, async (args) => ({
      contents: await readFile(args.path, "utf8"),
      loader: "text",
    }));
  },
};

await build({
  entryPoints: ["src/web/app-entry.ts"],
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2022",
  jsx: "automatic",
  jsxImportSource: "preact",
  plugins: [inlineCss],
  legalComments: "none",
  outfile: `${out}/ui/index.mjs`,
});

await build({
  entryPoints: ["src/app/index.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  loader: { ".wasm": "binary" },
  banner: {
    js: [
      'import { createRequire as __createRequire } from "node:module";',
      "const require = __createRequire(import.meta.url);",
    ].join("\n"),
  },
  legalComments: "none",
  outfile: `${out}/backend/sabun-miru-app.mjs`,
});

const manifest = JSON.parse(await readFile("app/app.json", "utf8"));
manifest.version = version;
await writeFile(`${out}/app.json`, `${JSON.stringify(manifest, null, 2)}\n`);
await writeFile(`${out}/README.md`, await readFile("app/README.md", "utf8"));
console.log(`app: ${out}`);
