// ファイルの文字から、クラスを読み取る。tree-sitter(WebAssembly 版)で、文字の形だけを調べる。対象のコードは動かさない(constitution I)。
// 言語を足すときは、LANGUAGES に定義を 1 つ足し、その言語の文法のパッケージ(wasm)を依存に足す。
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { Language, Parser, type Node } from "web-tree-sitter";
import type { ClassKind, ClassParserPort, ParsedClass, ParsedMethod } from "../core/ports";

interface LanguageDefinition {
  readonly name: string;
  /** 拡張子(ドットつき、小文字)ごとの、文法の wasm。 */
  readonly grammars: Readonly<Record<string, string>>;
  /** クラスを表す節の種類。 */
  readonly classNodes: Readonly<Record<string, ClassKind>>;
  /** 「使う」名前として拾う節の種類。 */
  readonly identifierNodes: readonly string[];
  readonly basesOf: (node: Node) => string[];
  readonly methodsOf: (node: Node) => ParsedMethod[];
}

const sha256 = (value: string): string => createHash("sha256").update(value).digest("hex");

/** メソッドの名前と、メソッドの節(デコレーターを含む)の文字の SHA-256。名前が読めなければ null。 */
const methodOf = (name: Node | null, whole: Node): ParsedMethod | null =>
  name === null ? null : { name: name.text, digest: sha256(whole.text) };

const text = (node: Node | null): string | null => (node === null ? null : node.text);

/** `a.b.C`、`C<T>`、`C[T]` の形から、最後の名前(C)を取る。読めなければ null。 */
function nameOfType(node: Node | null): string | null {
  if (node === null) return null;
  switch (node.type) {
    case "identifier":
    case "type_identifier":
      return node.text;
    case "attribute":
      return text(node.childForFieldName("attribute"));
    case "member_expression":
      return text(node.childForFieldName("property"));
    case "nested_type_identifier":
      return text(node.childForFieldName("name"));
    case "generic_type":
      return nameOfType(node.childForFieldName("name"));
    case "subscript":
      return nameOfType(node.childForFieldName("value"));
    default:
      return null;
  }
}

const notNull = (names: (string | null)[]): string[] => names.filter((n) => n !== null);

const TS_HERITAGE = new Set(["extends_clause", "implements_clause", "extends_type_clause"]);

const PYTHON: LanguageDefinition = {
  name: "python",
  grammars: { ".py": "tree-sitter-python/tree-sitter-python.wasm" },
  classNodes: { class_definition: "class" },
  identifierNodes: ["identifier"],
  basesOf: (node) =>
    notNull((node.childForFieldName("superclasses")?.namedChildren ?? []).map(nameOfType)),
  methodsOf: (node) =>
    (node.childForFieldName("body")?.namedChildren ?? []).flatMap((member) => {
      const def =
        member.type === "decorated_definition" ? member.childForFieldName("definition") : member;
      if (def?.type !== "function_definition") return [];
      return methodOf(def.childForFieldName("name"), member) ?? [];
    }),
};

const TYPESCRIPT: LanguageDefinition = {
  name: "typescript",
  grammars: {
    ".ts": "tree-sitter-typescript/tree-sitter-typescript.wasm",
    ".mts": "tree-sitter-typescript/tree-sitter-typescript.wasm",
    ".cts": "tree-sitter-typescript/tree-sitter-typescript.wasm",
    ".tsx": "tree-sitter-typescript/tree-sitter-tsx.wasm",
  },
  classNodes: {
    class_declaration: "class",
    abstract_class_declaration: "class",
    interface_declaration: "interface",
  },
  identifierNodes: ["type_identifier", "identifier"],
  basesOf: (node) => {
    const clauses = node.namedChildren
      .flatMap((c) => (c.type === "class_heritage" ? c.namedChildren : [c]))
      .filter((c) => TS_HERITAGE.has(c.type));
    return notNull(
      clauses.flatMap((clause) =>
        clause.namedChildren.filter((c) => c.type !== "type_arguments").map(nameOfType),
      ),
    );
  },
  methodsOf: (node) =>
    (node.childForFieldName("body")?.namedChildren ?? [])
      .filter((m) =>
        ["method_definition", "method_signature", "abstract_method_signature"].includes(m.type),
      )
      .flatMap((m) => methodOf(m.childForFieldName("name"), m) ?? []),
};

/** 対応する言語。足すときは、ここに定義を足す。 */
const LANGUAGES: readonly LanguageDefinition[] = [PYTHON, TYPESCRIPT];

function extensionOf(path: string): string {
  const file = path.slice(path.lastIndexOf("/") + 1);
  const dot = file.lastIndexOf(".");
  return dot < 0 ? "" : file.slice(dot).toLowerCase();
}

function parseClasses(def: LanguageDefinition, root: Node): ParsedClass[] {
  return root.descendantsOfType(Object.keys(def.classNodes)).flatMap((node) => {
    const name = text(node.childForFieldName("name"));
    const kind = def.classNodes[node.type];
    if (name === null || kind === undefined) return [];
    const uses = new Set<string>();
    for (const id of node.descendantsOfType([...def.identifierNodes])) {
      // 宣言の名前(クラス、メソッド、関数の名前)は、使っているのではない
      if (id.parent?.childForFieldName("name")?.id === id.id) continue;
      if (id.text !== name) uses.add(id.text);
    }
    return [
      {
        name,
        kind,
        bases: [...new Set(def.basesOf(node))],
        uses: [...uses],
        methods: def.methodsOf(node),
        digest: sha256(node.text),
      },
    ];
  });
}

/** 解析の道具と文法の wasm の中身。1 つのファイルにまとめた配布(MCP サーバーの束)で、ファイルの場所を探さずに読むために渡す。 */
export interface ParserAssets {
  /** `web-tree-sitter/web-tree-sitter.wasm` の中身。 */
  readonly runtime: Uint8Array;
  /** 文法の wasm の中身。キーは、`tree-sitter-python/tree-sitter-python.wasm` のような、パッケージからのパス。 */
  readonly grammars: Readonly<Record<string, Uint8Array>>;
}

export function createClassParser(assets?: ParserAssets): ClassParserPort {
  const require = createRequire(import.meta.url);
  const byExtension = new Map(
    LANGUAGES.flatMap((d) => Object.keys(d.grammars).map((ext) => [ext, d] as const)),
  );
  // 解析の道具と文法は、使うときに 1 度だけ読む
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
  const grammarSource = (wasm: string): string | Uint8Array => {
    if (assets === undefined) return require.resolve(wasm);
    const bytes = assets.grammars[wasm];
    if (bytes === undefined) throw new Error("grammar missing");
    return bytes;
  };
  const grammar = (wasm: string): Promise<Language> => {
    let loaded = languages.get(wasm);
    if (loaded === undefined) {
      // 文法は、解析の道具の準備が済んでから読む
      loaded = init().then(() => Language.load(grammarSource(wasm)));
      languages.set(wasm, loaded);
    }
    return loaded;
  };

  return {
    languageOf: (path) => byExtension.get(extensionOf(path))?.name ?? null,
    async parse(path, source) {
      const ext = extensionOf(path);
      const def = byExtension.get(ext);
      const wasm = def?.grammars[ext];
      if (def === undefined || wasm === undefined) return null;
      const language = await grammar(wasm);
      const parser = await init();
      // 言語を決めてから、解析が終わるまで、待つところがない(同時に呼ばれても、混ざらない)
      parser.setLanguage(language);
      const tree = parser.parse(source);
      if (tree === null) return null;
      try {
        const classes = parseClasses(def, tree.rootNode);
        // 形が崩れていて、クラスが 1 つも読めないときは、読めないファイルとする
        return classes.length === 0 && tree.rootNode.hasError ? null : classes;
      } finally {
        tree.delete();
      }
    },
  };
}
