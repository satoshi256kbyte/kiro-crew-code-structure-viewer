// CloudFormation のテンプレート(JSON の値)から、リソースの集まり(形式に依存しない形)を作る。AWS CDK の `cdk.out` のテンプレートも、同じ。
// 決められないものは、推測せず、未解決(HclUnresolved)のままにして、メモを付ける(docs/IaCの判定.md)。
// ここには、git の起動も、ファイルの読み書きも、YAML の解析もない。
import {
  HclRef,
  HclUnresolved,
  type IacNote,
  type IacResource,
  type IacValue,
  type TemplateValue,
} from "./iac-model";
import { hasUnresolved } from "./iac-resolve";
import { dirOf } from "./iac-paths";

const MAX_DEPTH = 30;
/** 式の文字を、画面に出すときの長さの上限。 */
const MAX_TEXT = 200;
/** 入れ子のスタック(1 つの箱。中は開かない)の種類と、元の場所の設定の名前。 */
const MODULE_SOURCE: Readonly<Record<string, string>> = {
  "AWS::CloudFormation::Stack": "TemplateURL",
  "AWS::Serverless::Application": "Location",
};
const FOR_EACH = "Fn::ForEach::";
const CDK_PATH = "aws:cdk:path";

type Obj = { readonly [key: string]: TemplateValue };
type Config = { [key: string]: IacValue };

/** `Ref: AWS::NoValue`。その設定を、ないものとして読む。 */
const NO_VALUE = Symbol("NoValue");
type Resolved = IacValue | typeof NO_VALUE;

const isObj = (v: TemplateValue | undefined): v is Obj =>
  v !== undefined && v !== null && typeof v === "object" && !Array.isArray(v);
const isList = (v: TemplateValue | undefined): v is readonly TemplateValue[] => Array.isArray(v);
const isTrue = (v: TemplateValue | undefined): boolean => v === true || v === "true";
const clip = (text: string): string => (text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) : text);
const text = (v: TemplateValue | undefined): string | null =>
  typeof v === "string" ? v : typeof v === "number" ? String(v) : null;

/** 単独のキーが、`Ref`、`Condition`、`Fn::…` の対応(関数の呼び出し)か。 */
function intrinsicOf(v: Obj): { name: string; arg: TemplateValue } | null {
  const keys = Object.keys(v);
  const name = keys[0];
  if (keys.length !== 1 || name === undefined) return null;
  return name === "Ref" || name === "Condition" || name.startsWith("Fn::")
    ? { name, arg: v[name] ?? null }
    : null;
}

const unresolved = (name: string, arg: TemplateValue): HclUnresolved =>
  new HclUnresolved(clip(`${name}: ${JSON.stringify(arg)}`), []);

/** 文字の中に入れてよい値の文字。入れられないものは null。 */
function textOf(v: Resolved): string | null {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  // `<種類>.<論理 ID>.<属性>` は、`${<論理 ID>.<属性>}` の形で残す
  if (v instanceof HclRef) return `\${${v.path.slice(v.path.indexOf(".") + 1)}}`;
  // 環境で決まる値(`${AWS::Partition}` など)は、書かれた形のまま残す
  if (v instanceof HclUnresolved && v.text.startsWith("${AWS::")) return v.text;
  return null;
}

class Template {
  private readonly parameters = new Map<string, string | number | boolean>();
  private readonly mappings: Obj;
  private readonly conditions: Obj;
  private readonly conditionMemo = new Map<string, boolean | null>();
  private readonly conditionVisiting = new Set<string>();
  readonly types = new Map<string, string>();

  constructor(root: Obj, resources: Obj) {
    const params = root["Parameters"];
    if (isObj(params)) {
      for (const [name, def] of Object.entries(params)) {
        if (!isObj(def)) continue;
        const fallback = def["Default"];
        const type = def["Type"];
        // `NoEcho` は、秘密。`AWS::SSM::Parameter::Value<…>` の既定値は、値でなく、鍵の名前。どちらも、置き換えない
        if (
          (typeof fallback === "string" ||
            typeof fallback === "number" ||
            typeof fallback === "boolean") &&
          !isTrue(def["NoEcho"]) &&
          !(typeof type === "string" && type.startsWith("AWS::SSM::Parameter::"))
        ) {
          this.parameters.set(name, fallback);
        }
      }
    }
    this.mappings = isObj(root["Mappings"]) ? root["Mappings"] : {};
    this.conditions = isObj(root["Conditions"]) ? root["Conditions"] : {};
    for (const [id, def] of Object.entries(resources)) {
      if (isObj(def) && typeof def["Type"] === "string") this.types.set(id, def["Type"]);
    }
  }

  /** 条件の名前が、真か偽かに決まるか。決まらないときは null。 */
  condition(name: string, depth = 0): boolean | null {
    const known = this.conditionMemo.get(name);
    if (known !== undefined) return known;
    const expr = this.conditions[name];
    if (expr === undefined || this.conditionVisiting.has(name) || depth > MAX_DEPTH) return null;
    this.conditionVisiting.add(name);
    const result = this.evaluate(expr, depth + 1);
    this.conditionVisiting.delete(name);
    this.conditionMemo.set(name, result);
    return result;
  }

  private evaluate(expr: TemplateValue, depth: number): boolean | null {
    if (!isObj(expr)) return null;
    const call = intrinsicOf(expr);
    if (call === null || depth > MAX_DEPTH) return null;
    const args = isList(call.arg) ? call.arg : [];
    switch (call.name) {
      case "Condition": {
        const name = text(call.arg);
        return name === null ? null : this.condition(name, depth + 1);
      }
      case "Fn::Equals": {
        const [a, b] = args.map((x) => this.literal(x, depth + 1));
        return a === null || b === null || a === undefined || b === undefined ? null : a === b;
      }
      case "Fn::Not": {
        const inner = args[0] === undefined ? null : this.evaluate(args[0], depth + 1);
        return inner === null ? null : !inner;
      }
      case "Fn::And":
      case "Fn::Or": {
        const results = args.map((x) => this.evaluate(x, depth + 1));
        const decisive = call.name === "Fn::Or";
        if (results.includes(decisive)) return decisive;
        return results.length > 0 && results.every((r) => r === !decisive) ? !decisive : null;
      }
      default:
        return null;
    }
  }

  /** 比べるための、文字にできる値。決まらないときは null。 */
  private literal(v: TemplateValue, depth: number): string | null {
    const resolved = this.resolve(v, depth);
    return typeof resolved === "string" ||
      typeof resolved === "number" ||
      typeof resolved === "boolean"
      ? String(resolved)
      : null;
  }

  resolve(v: TemplateValue, depth = 0): Resolved {
    if (depth > MAX_DEPTH) return new HclUnresolved("(深すぎる式)", []);
    if (v === null || typeof v !== "object") return v;
    if (isList(v)) {
      return v
        .map((item) => this.resolve(item, depth + 1))
        .filter((item): item is IacValue => item !== NO_VALUE);
    }
    const call = intrinsicOf(v);
    if (call !== null) return this.call(call.name, call.arg, depth);
    const out: Record<string, IacValue> = {};
    for (const [key, item] of Object.entries(v)) {
      const resolved = this.resolve(item, depth + 1);
      if (resolved !== NO_VALUE) {
        Object.defineProperty(out, key, {
          value: resolved,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
    }
    return out;
  }

  private call(name: string, arg: TemplateValue, depth: number): Resolved {
    switch (name) {
      case "Ref":
        return this.ref(text(arg), arg);
      case "Fn::GetAtt":
        return this.getAtt(arg);
      case "Fn::Join":
        return this.join(arg, depth);
      case "Fn::Sub":
        return this.sub(arg, depth);
      case "Fn::If":
        return this.ifThen(arg, depth);
      case "Fn::FindInMap":
        return this.findInMap(arg, depth);
      case "Fn::Select":
        return this.select(arg, depth);
      case "Fn::Base64":
        return this.resolve(arg, depth + 1);
      default:
        return unresolved(name, arg);
    }
  }

  private ref(target: string | null, arg: TemplateValue): Resolved {
    if (target === null) return unresolved("Ref", arg);
    if (target === "AWS::NoValue") return NO_VALUE;
    if (target.startsWith("AWS::")) return new HclUnresolved(`\${${target}}`, []);
    const value = this.parameters.get(target);
    if (value !== undefined) return value;
    const type = this.types.get(target);
    return type === undefined ? unresolved("Ref", arg) : new HclRef(`${type}.${target}`);
  }

  private getAtt(arg: TemplateValue): Resolved {
    // 文字の書き方(`A.B`)は、最初の `.` で分ける
    const dot = typeof arg === "string" ? arg.indexOf(".") : -1;
    const parts: readonly TemplateValue[] = isList(arg)
      ? arg
      : typeof arg !== "string"
        ? []
        : dot < 0
          ? [arg]
          : [arg.slice(0, dot), arg.slice(dot + 1)];
    const id = text(parts[0]);
    const attr = text(parts[1]);
    const type = id === null ? undefined : this.types.get(id);
    if (id === null || type === undefined) return unresolved("Fn::GetAtt", arg);
    return new HclRef(attr === null ? `${type}.${id}` : `${type}.${id}.${attr}`);
  }

  private join(arg: TemplateValue, depth: number): Resolved {
    const [delimiter, items] = isList(arg) ? arg : [];
    const list = items === undefined ? null : this.resolve(items, depth + 1);
    if (typeof delimiter !== "string" || !Array.isArray(list)) return unresolved("Fn::Join", arg);
    const parts = (list as readonly IacValue[]).map((item) => textOf(item));
    return parts.every((p): p is string => p !== null)
      ? parts.join(delimiter)
      : unresolved("Fn::Join", arg);
  }

  private sub(arg: TemplateValue, depth: number): Resolved {
    const template = isList(arg) ? arg[0] : arg;
    const variables = isList(arg) && isObj(arg[1]) ? arg[1] : {};
    if (typeof template !== "string") return unresolved("Fn::Sub", arg);
    const state = { failed: false };
    const out = template.replace(/\$\{([^}]*)\}/g, (whole, name: string) => {
      if (name.startsWith("!")) return `\${${name.slice(1)}}`;
      const given = variables[name];
      if (given !== undefined) {
        const piece = textOf(this.resolve(given, depth + 1));
        if (piece === null) state.failed = true;
        return piece ?? whole;
      }
      const parameter = this.parameters.get(name);
      if (parameter !== undefined) return String(parameter);
      const head = name.split(".")[0] ?? "";
      if (name.startsWith("AWS::") || this.types.has(head)) return whole;
      state.failed = true;
      return whole;
    });
    return state.failed ? unresolved("Fn::Sub", arg) : out;
  }

  private ifThen(arg: TemplateValue, depth: number): Resolved {
    const [name, yes, no] = isList(arg) ? arg : [];
    const chosen = typeof name === "string" ? this.condition(name) : null;
    if (chosen === null || yes === undefined || no === undefined) return unresolved("Fn::If", arg);
    return this.resolve(chosen ? yes : no, depth + 1);
  }

  private findInMap(arg: TemplateValue, depth: number): Resolved {
    const keys = (isList(arg) ? arg : []).map((k) => this.literal(k, depth + 1));
    const [map, first, second] = keys;
    if (keys.length !== 3 || map == null || first == null || second == null) {
      return unresolved("Fn::FindInMap", arg);
    }
    const top = this.mappings[map];
    const level = isObj(top) ? top[first] : undefined;
    const found = isObj(level) ? level[second] : undefined;
    return found === undefined ? unresolved("Fn::FindInMap", arg) : this.resolve(found, depth + 1);
  }

  private select(arg: TemplateValue, depth: number): Resolved {
    const [index, list] = isList(arg) ? arg : [];
    const i = index === undefined ? null : this.literal(index, depth + 1);
    const items = list === undefined ? null : this.resolve(list, depth + 1);
    if (i === null || !/^\d+$/.test(i) || !Array.isArray(items))
      return unresolved("Fn::Select", arg);
    const picked = (items as readonly IacValue[])[Number(i)];
    return picked === undefined ? unresolved("Fn::Select", arg) : picked;
  }
}

/** `${論理 ID}`、`${論理 ID.属性}` の、論理 ID。`${!…}` と、疑似パラメーターは、除く。 */
function subTargets(template: string, variables: Obj): string[] {
  const out: string[] = [];
  for (const m of template.matchAll(/\$\{([^}!][^}]*)\}/g)) {
    const head = (m[1] ?? "").split(".")[0] ?? "";
    if (!head.startsWith("AWS::") && variables[head] === undefined) out.push(head);
  }
  return out;
}

/** 設定の中の、指している先の論理 ID(`Ref`、`Fn::GetAtt`、`Fn::Sub`)。`known` にあるものだけ。 */
function referencedIds(value: TemplateValue, known: ReadonlySet<string>, depth = 0): string[] {
  if (depth > 100 || value === null || typeof value !== "object") return [];
  if (isList(value)) return value.flatMap((v) => referencedIds(v, known, depth + 1));
  const call = intrinsicOf(value);
  const found: string[] = [];
  if (call?.name === "Ref") {
    const id = text(call.arg);
    if (id !== null) found.push(id);
  } else if (call?.name === "Fn::GetAtt") {
    const id = isList(call.arg) ? text(call.arg[0]) : text(call.arg)?.split(".")[0];
    if (id !== undefined && id !== null) found.push(id);
  } else if (call?.name === "Fn::Sub") {
    const template = isList(call.arg) ? call.arg[0] : call.arg;
    const variables = isList(call.arg) && isObj(call.arg[1]) ? call.arg[1] : {};
    if (typeof template === "string") found.push(...subTargets(template, variables));
    if (isList(call.arg)) found.push(...referencedIds(call.arg[1] ?? null, known, depth + 1));
    return found.filter((id) => known.has(id));
  }
  for (const item of Object.values(value)) found.push(...referencedIds(item, known, depth + 1));
  return found.filter((id) => known.has(id));
}

/** `Properties` を、設定にする。対応でないとき(関数の呼び出しなど)は、空。 */
function configOf(template: Template, properties: TemplateValue | undefined): Config {
  if (!isObj(properties)) return {};
  const resolved = template.resolve(properties);
  const plain =
    typeof resolved === "object" &&
    resolved !== null &&
    !Array.isArray(resolved) &&
    !(resolved instanceof HclRef) &&
    !(resolved instanceof HclUnresolved);
  return plain ? (resolved as Config) : {};
}

/** CDK が付ける構成のパス。末尾の `/Resource` は、除く。 */
function cdkName(def: Obj, fallback: string): string {
  const metadata = def["Metadata"];
  const path = isObj(metadata) ? metadata[CDK_PATH] : undefined;
  if (typeof path !== "string" || path === "") return fallback;
  return path.endsWith("/Resource") ? path.slice(0, -"/Resource".length) : path;
}

/**
 * テンプレートの値から、リソースを作る。テンプレートでないとき(`Resources` の対応がない、形が合わない)は null。
 * `naming` が `cdk` のとき、箱の名前は、構成のパス(`Metadata` の `aws:cdk:path`)。
 */
export function readTemplate(
  path: string,
  value: TemplateValue,
  naming: "cloudformation" | "cdk",
): IacResource[] | null {
  if (!isObj(value)) return null;
  const resources = value["Resources"];
  if (!isObj(resources)) return null;
  const defs = Object.entries(resources);
  const hasVersion = value["AWSTemplateFormatVersion"] !== undefined;
  const hasAwsType = defs.some(([, d]) => {
    const type = isObj(d) ? d["Type"] : undefined;
    return typeof type === "string" && /^(AWS|Custom)::/.test(type);
  });
  if (!hasVersion && !hasAwsType) return null;

  const template = new Template(value, resources);
  const known = new Set(template.types.keys());
  const macro = value["Transform"] !== undefined;
  const out: IacResource[] = [];
  for (const [logicalId, def] of defs) {
    if (logicalId.startsWith(FOR_EACH)) {
      out.push({
        id: `${path}:${logicalId}`,
        type: "Fn::ForEach",
        name: logicalId.slice(FOR_EACH.length),
        kind: "resource",
        dir: dirOf(path),
        path,
        source: null,
        count: null,
        notes: macro ? ["for-each", "macro"] : ["for-each"],
        config: {},
        refs: [],
      });
      continue;
    }
    if (!isObj(def)) continue;
    const type = def["Type"];
    if (typeof type !== "string") continue;
    const notes: IacNote[] = [];
    const conditionName = def["Condition"];
    const present = typeof conditionName === "string" ? template.condition(conditionName) : true;
    // 条件が、偽に決まるリソースは、作られない。決まらないものは、断りを付けて出す
    if (present === false) continue;
    if (present === null) notes.push("unresolved");
    const properties = def["Properties"];
    const config = configOf(template, properties);
    if (hasUnresolved(config) && !notes.includes("unresolved")) notes.push("unresolved");
    if (macro) notes.push("macro");
    const sourceKey = MODULE_SOURCE[type];
    const source = sourceKey === undefined ? null : config[sourceKey];
    const dependsOn = def["DependsOn"];
    const depends = isList(dependsOn) ? dependsOn.map(text) : [text(dependsOn)];
    const refs = new Set([
      ...referencedIds(properties ?? null, known),
      ...depends.filter((id): id is string => id !== null && known.has(id)),
    ]);
    refs.delete(logicalId);
    out.push({
      id: `${path}:${logicalId}`,
      type,
      name: naming === "cdk" ? cdkName(def, logicalId) : logicalId,
      kind: sourceKey === undefined ? "resource" : "module",
      dir: dirOf(path),
      path,
      source: typeof source === "string" ? source : null,
      count: null,
      notes,
      config,
      refs: [...refs].map((id) => `${path}:${id}`),
    });
  }
  return out;
}
