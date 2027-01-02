// App のバックエンドの入口。wasm は、束の中身で渡す(1 ファイルの配布。scripts/build-app.mjs)。
import hclWasm from "../../node_modules/@tree-sitter-grammars/tree-sitter-hcl/tree-sitter-hcl.wasm";
import pythonWasm from "../../node_modules/tree-sitter-python/tree-sitter-python.wasm";
import tsxWasm from "../../node_modules/tree-sitter-typescript/tree-sitter-tsx.wasm";
import typescriptWasm from "../../node_modules/tree-sitter-typescript/tree-sitter-typescript.wasm";
import runtimeWasm from "../../node_modules/web-tree-sitter/web-tree-sitter.wasm";
import { startAppBackend } from "./main";

const server = startAppBackend({
  env: process.env,
  parserAssets: {
    runtime: runtimeWasm,
    grammars: {
      "@tree-sitter-grammars/tree-sitter-hcl/tree-sitter-hcl.wasm": hclWasm,
      "tree-sitter-python/tree-sitter-python.wasm": pythonWasm,
      "tree-sitter-typescript/tree-sitter-typescript.wasm": typescriptWasm,
      "tree-sitter-typescript/tree-sitter-tsx.wasm": tsxWasm,
    },
  },
});
const stop = (): void => {
  server.close(() => process.exit(0));
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
