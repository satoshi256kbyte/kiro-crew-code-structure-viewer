import { defineConfig } from "vite";

// 画面は src/web。出力は dist/web で、サーバー(Hono)が配る(constitution VI: 1 プロセス)。
export default defineConfig({
  root: "src/web",
  build: { outDir: "../../dist/web", emptyOutDir: true },
  oxc: { jsx: { runtime: "automatic", importSource: "preact" } },
});
