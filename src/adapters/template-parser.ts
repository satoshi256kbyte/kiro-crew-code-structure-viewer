// CloudFormation のテンプレート(JSON、YAML)の文字から、値を読み取る。文字の形だけを調べる。対象のコードは動かさない(constitution I)。
// YAML は、構文の木(`yaml` の `parseDocument`)のまま読み、短い書き方(`!Ref` など)を、長い書き方(`{"Ref": ...}`)にそろえる。
// タグは、名前だけを見る。型づけられた値は作らない。エイリアスの展開には、上限をかける(YAML の爆弾)。
import {
  isAlias,
  isMap,
  isScalar,
  isSeq,
  parseDocument,
  type Node as YamlNode,
  type Document,
} from "yaml";
import type { TemplateValue } from "../core/iac-model";
import type { TemplateParserPort } from "../core/ports";

/** 展開したあとの、節の数の上限。 */
const MAX_NODES = 200_000;
/** 入れ子の深さの上限。 */
const MAX_DEPTH = 64;
/** エイリアスをたどる回数の上限(展開したあとの数)。`yaml` の `maxAliasCount` は、`toJS` でしか働かないので、こちらで数える。 */
const MAX_ALIASES = 100;

/** 上限を超えたことを、読み取りの失敗として、上へ知らせる。 */
class LimitError extends Error {}

const isPlainTag = (tag: string | undefined): boolean => tag === undefined || !tag.startsWith("!");

/** `!Ref`、`!GetAtt` などを、長い書き方の名前にする。`!Ref` と `!Condition` は、`Fn::` を付けない。 */
const intrinsicName = (tag: string): string =>
  tag === "!Ref" || tag === "!Condition" ? tag.slice(1) : `Fn::${tag.slice(1)}`;

/** `!GetAtt A.B` は、`["A", "B"]`(最初の `.` で分ける)。 */
function getAttOf(value: TemplateValue): TemplateValue {
  if (typeof value !== "string") return value;
  const dot = value.indexOf(".");
  return dot < 0 ? [value] : [value.slice(0, dot), value.slice(dot + 1)];
}

class Walker {
  private count = 0;
  private aliases = 0;

  constructor(private readonly doc: Document) {}

  walk(node: unknown, depth: number): TemplateValue {
    this.count += 1;
    if (this.count > MAX_NODES || depth > MAX_DEPTH) throw new LimitError();
    if (isAlias(node)) {
      this.aliases += 1;
      if (this.aliases > MAX_ALIASES) throw new LimitError();
      const target = node.resolve(this.doc);
      if (target === undefined) throw new LimitError();
      return this.walk(target, depth + 1);
    }
    const tag = (node as { tag?: string } | null)?.tag;
    const value = this.plain(node, depth);
    if (isPlainTag(tag) || tag === undefined) return value;
    const name = intrinsicName(tag);
    return { [name]: name === "Fn::GetAtt" ? getAttOf(value) : value };
  }

  private plain(node: unknown, depth: number): TemplateValue {
    if (isScalar(node)) {
      const v = node.value;
      if (v === null || typeof v === "string" || typeof v === "boolean") return v;
      if (typeof v === "number") return Number.isFinite(v) ? v : String(v);
      // 型づけられた値(日時、バイナリなど)は、作らない(コアのスキーマでは、ここに来ない)
      return null;
    }
    if (isSeq(node)) return node.items.map((item) => this.walk(item, depth + 1));
    if (isMap(node)) {
      const out: Record<string, TemplateValue> = {};
      for (const pair of node.items) {
        const key = pair.key as YamlNode | null;
        const name = isScalar(key) ? String(key.value) : null;
        // 複雑なキー、マージキー(`<<`)は、読めない(推測しない)
        if (name === null || name === "<<") throw new LimitError();
        Object.defineProperty(out, name, {
          value: this.walk(pair.value, depth + 1),
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      return out;
    }
    return null;
  }
}

/** JSON の値を、自分で作った入れ物に移す(`__proto__` などのキーを、ふつうのキーとして持つ)。 */
function copyJson(value: unknown, depth: number, budget: { left: number }): TemplateValue {
  budget.left -= 1;
  if (budget.left < 0 || depth > MAX_DEPTH) throw new LimitError();
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return value;
  if (Array.isArray(value)) return value.map((v) => copyJson(v, depth + 1, budget));
  if (typeof value === "object") {
    const out: Record<string, TemplateValue> = {};
    for (const [k, v] of Object.entries(value)) {
      Object.defineProperty(out, k, {
        value: copyJson(v, depth + 1, budget),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  }
  throw new LimitError();
}

function parseYaml(source: string): TemplateValue | null {
  const doc = parseDocument(source, {
    uniqueKeys: true,
    schema: "core",
    version: "1.2",
    strict: true,
  });
  // 未知のタグ(`TAG_RESOLVE_FAILED`)は、警告に入る。木にタグが残るので、読める。誤りがあるときは、読まない
  if (doc.errors.length > 0) return null;
  return new Walker(doc).walk(doc.contents, 0);
}

export function createTemplateParser(): TemplateParserPort {
  return {
    parse(path, source) {
      try {
        if (/\.json$/i.test(path)) {
          return copyJson(JSON.parse(source) as unknown, 0, { left: MAX_NODES });
        }
        return parseYaml(source);
      } catch {
        // 理由の文に、ソースの一部が入りうるので、捨てる(constitution II)
        return null;
      }
    },
  };
}
