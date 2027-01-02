// Terraform(HCL、JSON)のファイルの文字から、ブロックと値を読み取る。tree-sitter(WebAssembly 版)で、文字の形だけを調べる。
// 対象のコードは動かさない(constitution I)。`terraform` も動かさない。
import type { Node } from "web-tree-sitter";
import {
  HclCall,
  HclRef,
  HclTemplate,
  HclUnresolved,
  type HclBlock,
  type HclBody,
  type HclDocument,
  type HclValue,
} from "../core/iac-model";
import type { HclParserPort } from "../core/ports";
import { grammarLoader, type ParserAssets } from "./tree-sitter-loader";

const GRAMMAR = "@tree-sitter-grammars/tree-sitter-hcl/tree-sitter-hcl.wasm";
/** 式の文字を、画面に出すときの長さの上限。 */
const MAX_TEXT = 200;
const SPLAT_OR_DIRECTIVE = new Set(["attr_splat", "full_splat", "template_directive"]);

const clip = (text: string): string => (text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) : text);

/** `"abc"` の文字(途中に式がなければ)。式があれば null。 */
function plainString(node: Node): string | null {
  let out = "";
  for (const child of node.namedChildren) {
    if (child.type === "template_literal") out += child.text;
    else if (!child.type.startsWith("quoted_template_") && child.type !== "heredoc_start") {
      if (!child.type.startsWith("heredoc_")) return null;
    }
  }
  return out;
}

/** 式の中の、指している先(`aws_vpc.main.id` の形。添字は落とす)。 */
function refsIn(node: Node): string[] {
  const out: string[] = [];
  for (const variable of node.descendantsOfType("variable_expr")) {
    // 対応の鍵(`{ Name = ... }` の `Name`)は、指している先ではない
    const holder = variable.parent;
    if (holder?.parent?.type === "object_elem" && holder.parent.namedChildren[0]?.id === holder.id)
      continue;
    out.push(traversalOf(variable));
  }
  return out;
}

/** `variable_expr` と、そのあとに続く `get_attr` を、`a.b.c` の文字にする(添字は落とす)。 */
function traversalOf(variable: Node): string {
  const parts = [variable.text];
  for (let next = variable.nextNamedSibling; next !== null; next = next.nextNamedSibling) {
    if (next.type === "get_attr") parts.push(next.namedChildren[0]?.text ?? "");
    else if (next.type !== "index") break;
  }
  return parts.join(".");
}

function literal(node: Node): HclValue {
  const inner = node.namedChildren[0];
  if (inner === undefined) return new HclUnresolved(clip(node.text), []);
  switch (inner.type) {
    case "numeric_lit":
      return Number(inner.text);
    case "bool_lit":
      return inner.text === "true";
    case "null_lit":
      return null;
    case "string_lit":
      return plainString(inner) ?? new HclUnresolved(clip(node.text), []);
    default:
      return new HclUnresolved(clip(node.text), []);
  }
}

function templateParts(node: Node): HclValue[] | null {
  const parts: HclValue[] = [];
  for (const child of node.namedChildren) {
    if (child.type === "template_literal") parts.push(child.text);
    else if (child.type === "template_interpolation") {
      const expr = child.namedChildren.find((c) => c.type === "expression");
      if (expr === undefined) return null;
      parts.push(value(expr));
    } else if (SPLAT_OR_DIRECTIVE.has(child.type) || child.type.includes("directive")) return null;
  }
  return parts;
}

/** 対応の鍵。名前(`Name`)か、文字(`"Name"`)。式(`(x)`)は読まない。 */
function keyOf(node: Node | undefined): string | null {
  if (node === undefined) return null;
  const inner = node.namedChildren[0];
  if (inner?.type === "variable_expr" && node.namedChildren.length === 1) return inner.text;
  if (inner?.type === "literal_value") {
    const v = literal(inner);
    return typeof v === "string" ? v : typeof v === "number" ? String(v) : null;
  }
  return null;
}

/** 式 1 つを、値にする。 */
function value(expression: Node): HclValue {
  const first = expression.namedChildren[0];
  if (first === undefined) return new HclUnresolved(clip(expression.text), []);
  const unresolved = (): HclUnresolved =>
    new HclUnresolved(clip(expression.text), refsIn(expression));
  switch (first.type) {
    case "literal_value":
      return literal(first);
    case "variable_expr": {
      const rest = expression.namedChildren.slice(1);
      if (rest.every((c) => c.type === "get_attr" || c.type === "index")) {
        return new HclRef(traversalOf(first));
      }
      return unresolved();
    }
    case "collection_value": {
      const collection = first.namedChildren[0];
      if (collection?.type === "tuple") {
        return collection.namedChildren.filter((c) => c.type === "expression").map(value);
      }
      if (collection?.type === "object") {
        const out: Record<string, HclValue> = {};
        for (const elem of collection.namedChildren.filter((c) => c.type === "object_elem")) {
          const [key, item] = elem.namedChildren;
          const name = keyOf(key);
          if (name === null || item === undefined) return unresolved();
          out[name] = value(item);
        }
        return out;
      }
      return unresolved();
    }
    case "template_expr": {
      const body = first.namedChildren[0];
      if (body === undefined) return unresolved();
      const parts = templateParts(body);
      if (parts === null) return unresolved();
      return new HclTemplate(parts, clip(expression.text));
    }
    case "function_call": {
      const name = first.namedChildren[0]?.text ?? "";
      const args = first.namedChildren.find((c) => c.type === "function_arguments");
      if (args === undefined || args.text.includes("...")) return unresolved();
      return new HclCall(name, args.namedChildren.map(value), clip(expression.text));
    }
    case "operation": {
      // `-1` のような、符号つきの数
      if (/^-\d+(\.\d+)?$/.test(expression.text)) return Number(expression.text);
      return unresolved();
    }
    default:
      return unresolved();
  }
}

function bodyOf(node: Node | undefined): HclBody {
  const attrs: { name: string; value: HclValue }[] = [];
  const blocks: HclBlock[] = [];
  for (const child of node?.namedChildren ?? []) {
    if (child.type === "attribute") {
      const name = child.namedChildren[0]?.text;
      const expr = child.namedChildren.find((c) => c.type === "expression");
      if (name !== undefined && expr !== undefined) attrs.push({ name, value: value(expr) });
    } else if (child.type === "block") {
      const block = blockOf(child);
      if (block !== null) blocks.push(block);
    }
  }
  return { attrs, blocks };
}

function blockOf(node: Node): HclBlock | null {
  const type = node.namedChildren[0]?.text;
  if (type === undefined) return null;
  const labels = node.namedChildren
    .slice(1)
    .filter((c) => c.type === "string_lit" || c.type === "identifier")
    .map((c) => (c.type === "string_lit" ? (plainString(c) ?? "") : c.text));
  return { type, labels, body: bodyOf(node.namedChildren.find((c) => c.type === "body")) };
}

// --- JSON(`.tf.json`) ---

const WHOLE_REF = /^\$\{\s*([A-Za-z_][\w-]*(?:\.[\w-]+|\[[^\]]*\])*)\s*\}$/;

function jsonString(text: string): HclValue {
  if (!text.includes("${")) return text;
  const whole = WHOLE_REF.exec(text);
  if (whole?.[1] !== undefined) return new HclRef(whole[1].replace(/\[[^\]]*\]/g, ""));
  const refs = [...text.matchAll(/\$\{\s*([A-Za-z_][\w-]*(?:\.[\w-]+)*)/g)].map((m) => m[1] ?? "");
  return new HclUnresolved(clip(text), refs);
}

function jsonValue(v: unknown): HclValue {
  if (typeof v === "string") return jsonString(v);
  if (typeof v === "number" || typeof v === "boolean" || v === null) return v;
  if (Array.isArray(v)) return v.map(jsonValue);
  if (typeof v === "object") {
    return Object.fromEntries(Object.entries(v).map(([k, item]) => [k, jsonValue(item)]));
  }
  return new HclUnresolved("", []);
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** JSON のブロックの本体は、対応か、対応の一覧(同じ種類が複数あるとき)。 */
const recordsOf = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter(isRecord) : isRecord(v) ? [v] : [];

function jsonBody(v: Record<string, unknown>): HclBody {
  return {
    attrs: Object.entries(v).map(([name, item]) => ({ name, value: jsonValue(item) })),
    blocks: [],
  };
}

function jsonDocument(root: unknown): HclDocument | null {
  if (!isRecord(root)) return null;
  const blocks: HclBlock[] = [];
  for (const type of ["resource", "data"] as const) {
    for (const byType of recordsOf(root[type])) {
      for (const [kind, named] of Object.entries(byType)) {
        for (const byName of recordsOf(named)) {
          for (const [name, body] of Object.entries(byName)) {
            for (const one of recordsOf(body)) {
              blocks.push({ type, labels: [kind, name], body: jsonBody(one) });
            }
          }
        }
      }
    }
  }
  for (const type of ["module", "variable"] as const) {
    for (const byName of recordsOf(root[type])) {
      for (const [name, body] of Object.entries(byName)) {
        for (const one of recordsOf(body)) {
          blocks.push({ type, labels: [name], body: jsonBody(one) });
        }
      }
    }
  }
  for (const locals of recordsOf(root["locals"])) {
    blocks.push({ type: "locals", labels: [], body: jsonBody(locals) });
  }
  return { blocks };
}

export function createHclParser(assets?: ParserAssets): HclParserPort {
  const load = grammarLoader(assets);
  return {
    async parse(path, source) {
      if (path.toLowerCase().endsWith(".tf.json")) {
        try {
          return jsonDocument(JSON.parse(source) as unknown);
        } catch {
          return null;
        }
      }
      const { parser, language } = await load(GRAMMAR);
      // 言語を決めてから、解析が終わるまで、待つところがない(同時に呼ばれても、混ざらない)
      parser.setLanguage(language);
      const tree = parser.parse(source);
      if (tree === null) return null;
      try {
        // 形が崩れているファイルは、一部だけを読むと、前後の比べが狂うので、読めないファイルとする
        if (tree.rootNode.hasError) return null;
        const body = tree.rootNode.namedChildren.find((c) => c.type === "body");
        return { blocks: bodyOf(body).blocks };
      } finally {
        tree.delete();
      }
    },
  };
}
