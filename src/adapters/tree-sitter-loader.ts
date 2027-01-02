// tree-sitter(WebAssembly 版)の解析の道具と、文法の wasm を、使うときに 1 度だけ読む。クラス図と IaC の構成図が、同じものを共有する。
import { createRequire } from "node:module";
import { Language, Parser } from "web-tree-sitter";

/** 解析の道具と文法の wasm の中身。1 つのファイルにまとめた配布(MCP サーバーの束)で、ファイルの場所を探さずに読むために渡す。 */
export interface ParserAssets {
  /** `web-tree-sitter/web-tree-sitter.wasm` の中身。 */
  readonly runtime: Uint8Array;
  /** 文法の wasm の中身。キーは、`tree-sitter-python/tree-sitter-python.wasm` のような、パッケージからのパス。 */
  readonly grammars: Readonly<Record<string, Uint8Array>>;
}

/** 文法を読み、その言語に切り替えた解析の道具を返す。切り替えから解析の終わりまで、待つところを挟まないこと(同時に呼ばれても、混ざらない)。 */
export type GrammarLoader = (wasm: string) => Promise<{ parser: Parser; language: Language }>;

const DEFAULT_KEY = {};
const loaders = new WeakMap<object, GrammarLoader>();

function create(assets: ParserAssets | undefined): GrammarLoader {
  const require = createRequire(import.meta.url);
  // 解析の道具は、使うときに 1 度だけ準備する
  let ready: Promise<Parser> | null = null;
  const init = (): Promise<Parser> => {
    ready ??= Parser.init(
      assets === undefined
        ? { locateFile: () => require.resolve("web-tree-sitter/web-tree-sitter.wasm") }
        : { wasmBinary: assets.runtime },
    ).then(() => new Parser());
    return ready;
  };
  const languages = new Map<string, Promise<Language>>();
  const source = (wasm: string): string | Uint8Array => {
    if (assets === undefined) return require.resolve(wasm);
    const bytes = assets.grammars[wasm];
    if (bytes === undefined) throw new Error("grammar missing");
    return bytes;
  };
  return async (wasm) => {
    let loaded = languages.get(wasm);
    if (loaded === undefined) {
      // 文法は、解析の道具の準備が済んでから読む
      loaded = init().then(() => Language.load(source(wasm)));
      languages.set(wasm, loaded);
    }
    const language = await loaded;
    const parser = await init();
    return { parser, language };
  };
}

/** 同じ `assets`(なければ、既定)には、同じ読み手を返す。 */
export function grammarLoader(assets?: ParserAssets): GrammarLoader {
  const key = assets ?? DEFAULT_KEY;
  let loader = loaders.get(key);
  if (loader === undefined) {
    loader = create(assets);
    loaders.set(key, loader);
  }
  return loader;
}
