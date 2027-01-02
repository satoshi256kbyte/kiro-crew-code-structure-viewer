// 入口: 標準入力から読み、標準出力へ書く。標準出力は、プロトコルのメッセージだけ。ログは標準エラーへ。
import hclWasm from "../../node_modules/@tree-sitter-grammars/tree-sitter-hcl/tree-sitter-hcl.wasm";
import pythonWasm from "../../node_modules/tree-sitter-python/tree-sitter-python.wasm";
import tsxWasm from "../../node_modules/tree-sitter-typescript/tree-sitter-tsx.wasm";
import typescriptWasm from "../../node_modules/tree-sitter-typescript/tree-sitter-typescript.wasm";
import runtimeWasm from "../../node_modules/web-tree-sitter/web-tree-sitter.wasm";
import appScript from "../../dist/embed/app.txt";
import appStyle from "../../dist/embed/style.txt";
import { buildEmbedHtml } from "./embed-html";
import { startMcp } from "./main";

declare const __VERSION__: string;

const runtime = startMcp({
  env: process.env,
  cwd: process.cwd(),
  version: __VERSION__,
  html: buildEmbedHtml({ script: appScript, style: appStyle }),
  parserAssets: {
    runtime: runtimeWasm,
    grammars: {
      "@tree-sitter-grammars/tree-sitter-hcl/tree-sitter-hcl.wasm": hclWasm,
      "tree-sitter-python/tree-sitter-python.wasm": pythonWasm,
      "tree-sitter-typescript/tree-sitter-typescript.wasm": typescriptWasm,
      "tree-sitter-typescript/tree-sitter-tsx.wasm": tsxWasm,
    },
  },
  write: (line) => process.stdout.write(line),
});
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  runtime.feed(chunk);
});
process.on("SIGTERM", () => process.exit(0));
process.on("SIGINT", () => process.exit(0));
