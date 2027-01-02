// HCL のブロックから、リソースの集まり(形式に依存しない形)を作る。同じフォルダーの、変数と `locals` を置き換える。
// 決められないものは、推測せず、未解決(HclUnresolved)のままにして、メモを付ける(docs/IaCの判定.md)。
import {
  HclCall,
  HclRef,
  HclTemplate,
  HclUnresolved,
  type HclBlock,
  type HclBody,
  type HclDocument,
  type HclValue,
  type IacNote,
  type IacResource,
  type IacValue,
} from "./iac-model";

/** 別のフォルダー、別の物を指す頭の名前。リソースの指している先には、ならない。 */
const NOT_RESOURCE = new Set([
  "var",
  "local",
  "data",
  "each",
  "count",
  "self",
  "path",
  "terraform",
]);
const MAX_DEPTH = 20;

type Config = { [key: string]: IacValue };

export interface ResolvedFolder {
  readonly resources: readonly IacResource[];
  /** `data` ブロックの数(箱にしない)。 */
  readonly dataSources: number;
}

const isPlainObject = (v: unknown): v is { readonly [key: string]: unknown } =>
  typeof v === "object" &&
  v !== null &&
  !Array.isArray(v) &&
  !(v instanceof HclRef) &&
  !(v instanceof HclUnresolved) &&
  !(v instanceof HclTemplate) &&
  !(v instanceof HclCall);

/** 置き換えに使える値か: 文字、数、真偽、null と、それだけでできた一覧と対応。 */
function isLiteral(v: IacValue): boolean {
  if (v === null || typeof v !== "object") return true;
  if (v instanceof HclRef || v instanceof HclUnresolved) return false;
  if (Array.isArray(v)) return v.every(isLiteral);
  return Object.values(v).every(isLiteral);
}

class Scope {
  private readonly variables = new Map<string, HclValue>();
  private readonly localValues = new Map<string, HclValue>();
  private readonly policies = new Map<string, IacValue>();
  private readonly resolvingLocals = new Set<string>();

  addVariable(name: string, fallback: HclValue | undefined): void {
    if (fallback !== undefined) this.variables.set(name, fallback);
  }
  addLocal(name: string, value: HclValue): void {
    this.localValues.set(name, value);
  }
  addPolicy(name: string, value: IacValue): void {
    this.policies.set(name, value);
  }

  /** 値の中の、置き換えられるものを置き換える。 */
  resolve(v: HclValue, depth = 0): IacValue {
    if (depth > MAX_DEPTH) return new HclUnresolved("(深すぎる式)", []);
    if (v === null || typeof v !== "object") return v;
    if (v instanceof HclRef) return this.resolveRef(v, depth);
    if (v instanceof HclUnresolved) return v;
    if (v instanceof HclTemplate) return this.resolveTemplate(v, depth);
    if (v instanceof HclCall) return this.resolveCall(v, depth);
    if (Array.isArray(v)) return v.map((item: HclValue) => this.resolve(item, depth + 1));
    if (isPlainObject(v)) {
      return Object.fromEntries(
        Object.entries(v).map(([k, item]) => [k, this.resolve(item, depth + 1)]),
      );
    }
    return v as IacValue;
  }

  private resolveRef(ref: HclRef, depth: number): IacValue {
    const parts = ref.path.split(".");
    if (parts[0] === "var" && parts.length === 2) {
      const fallback = this.variables.get(parts[1] ?? "");
      if (fallback === undefined) return new HclUnresolved(ref.path, []);
      const resolved = this.resolve(fallback, depth + 1);
      return isLiteral(resolved) ? resolved : new HclUnresolved(ref.path, []);
    }
    if (parts[0] === "local" && parts.length === 2) {
      const name = parts[1] ?? "";
      const value = this.localValues.get(name);
      if (value === undefined || this.resolvingLocals.has(name)) {
        return new HclUnresolved(ref.path, []);
      }
      this.resolvingLocals.add(name);
      try {
        return this.resolve(value, depth + 1);
      } finally {
        this.resolvingLocals.delete(name);
      }
    }
    if (parts[0] === "data" && parts[1] === "aws_iam_policy_document" && parts[3] === "json") {
      const policy = this.policies.get(parts[2] ?? "");
      if (policy !== undefined && parts.length === 4) return policy;
    }
    return ref;
  }

  private resolveTemplate(t: HclTemplate, depth: number): IacValue {
    const parts = t.parts.map((p) => this.resolve(p, depth + 1));
    const texts = parts.map((p) =>
      typeof p === "string" || typeof p === "number" || typeof p === "boolean" ? String(p) : null,
    );
    if (texts.every((p) => p !== null)) return texts.join("");
    return new HclUnresolved(t.text, refsOfValues(parts));
  }

  private resolveCall(call: HclCall, depth: number): IacValue {
    // `jsonencode(x)` は、x として読む。ほかの関数は、結果を決めない
    if (call.name === "jsonencode" && call.args.length === 1 && call.args[0] !== undefined) {
      return this.resolve(call.args[0], depth + 1);
    }
    return new HclUnresolved(
      call.text,
      refsOfValues(call.args.map((a) => this.resolve(a, depth + 1))),
    );
  }
}

/** 値の中の、指している先(参照と、未解決の式の中の参照)。 */
function refsOfValues(values: readonly IacValue[]): string[] {
  const out: string[] = [];
  const walk = (v: IacValue): void => {
    if (v instanceof HclRef) out.push(v.path);
    else if (v instanceof HclUnresolved) out.push(...v.refs);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v !== null && typeof v === "object") Object.values(v).forEach(walk);
  };
  values.forEach(walk);
  return out;
}

/** 本体の属性と、入れ子のブロックを、設定にする。同じ種類のブロックは、対応の一覧になる。`dynamic` は、読まない(メモ用に数える)。 */
function configOf(scope: Scope, body: HclBody): { config: Config; dynamic: boolean } {
  const config: Config = {};
  let dynamic = false;
  for (const { name, value } of body.attrs) config[name] = scope.resolve(value);
  const groups = new Map<string, IacValue[]>();
  for (const block of body.blocks) {
    if (block.type === "dynamic") {
      dynamic = true;
      continue;
    }
    const inner = configOf(scope, block.body);
    dynamic ||= inner.dynamic;
    groups.set(block.type, [...(groups.get(block.type) ?? []), inner.config]);
  }
  for (const [type, list] of groups) {
    const existing = config[type];
    config[type] = Array.isArray(existing) ? [...(existing as IacValue[]), ...list] : list;
  }
  return { config, dynamic };
}

const attrOf = (body: HclBody, name: string): HclValue | undefined =>
  body.attrs.find((a) => a.name === name)?.value;

/** `data "aws_iam_policy_document"` を、IAM の決めの形(`Statement`)にする。 */
function policyDocument(scope: Scope, body: HclBody): IacValue {
  const { config } = configOf(scope, body);
  const statements = Array.isArray(config["statement"]) ? config["statement"] : [];
  const out = statements.filter(isPlainObject).map((s) => {
    const principals = Array.isArray(s["principals"]) ? s["principals"].filter(isPlainObject) : [];
    const principal: Config = {};
    for (const p of principals) {
      const type = typeof p["type"] === "string" ? p["type"] : "";
      const ids = p["identifiers"] as IacValue;
      if (type === "*") principal["AWS"] = ids;
      else if (type !== "") principal[type] = ids;
    }
    const statement: Config = {
      Effect: (s["effect"] as IacValue | undefined) ?? "Allow",
      Action: (s["actions"] as IacValue | undefined) ?? [],
      Resource: (s["resources"] as IacValue | undefined) ?? [],
    };
    if (principals.length > 0) statement["Principal"] = principal;
    return statement;
  });
  return { Statement: out };
}

function noteOf(value: IacValue | undefined): number | "count" | null {
  if (value === undefined) return null;
  return typeof value === "number" ? value : "count";
}

/** 指している先(同じフォルダーの、リソースとモジュールの `id`)。 */
function targetsOf(folder: string, config: Config, known: ReadonlySet<string>): string[] {
  const out = new Set<string>();
  for (const path of refsOfValues(Object.values(config))) {
    const [head, second] = path.split(".");
    if (head === undefined || second === undefined || NOT_RESOURCE.has(head)) continue;
    const address = `${head}.${second}`;
    const id = folder === "" ? address : `${folder}/${address}`;
    if (known.has(id)) out.add(id);
  }
  return [...out];
}

export function hasUnresolved(v: IacValue): boolean {
  if (v instanceof HclUnresolved) return true;
  if (v instanceof HclRef) return false;
  if (Array.isArray(v)) return v.some(hasUnresolved);
  if (v !== null && typeof v === "object") return Object.values(v).some(hasUnresolved);
  return false;
}

/**
 * 1 つのフォルダーのファイルから、リソースを作る。`documents` は、ファイルのパスと、その中のブロック。
 * `dir` は、フォルダーのパス(リポジトリの直下なら空)。
 */
export function resolveFolder(
  dir: string,
  documents: readonly { readonly path: string; readonly document: HclDocument }[],
): ResolvedFolder {
  const scope = new Scope();
  const blocks: { path: string; block: HclBlock }[] = documents.flatMap((d) =>
    d.document.blocks.map((block) => ({ path: d.path, block })),
  );
  let dataSources = 0;
  for (const { block } of blocks) {
    if (block.type === "variable" && block.labels[0] !== undefined) {
      scope.addVariable(block.labels[0], attrOf(block.body, "default"));
    } else if (block.type === "locals") {
      for (const { name, value } of block.body.attrs) scope.addLocal(name, value);
    }
  }
  for (const { block } of blocks) {
    if (block.type !== "data") continue;
    dataSources += 1;
    const [kind, name] = block.labels;
    if (kind === "aws_iam_policy_document" && name !== undefined) {
      scope.addPolicy(name, policyDocument(scope, block.body));
    }
  }

  const drafts = new Map<string, Omit<IacResource, "refs">>();
  for (const { path, block } of blocks) {
    const isModule = block.type === "module";
    if (block.type !== "resource" && !isModule) continue;
    const labels = isModule ? ["module", block.labels[0]] : block.labels;
    const type = labels[0];
    const name = labels[1];
    if (type === undefined || name === undefined) continue;
    const address = `${type}.${name}`;
    const id = dir === "" ? address : `${dir}/${address}`;
    const { config, dynamic } = configOf(scope, block.body);
    const notes: IacNote[] = [];
    const count = noteOf(config["count"]);
    if (count === "count") notes.push("count");
    if (config["for_each"] !== undefined) notes.push("for-each");
    if (dynamic) notes.push("dynamic");
    if (hasUnresolved(config)) notes.push("unresolved");
    const source = isModule && typeof config["source"] === "string" ? config["source"] : null;
    drafts.set(id, {
      id,
      type,
      name,
      kind: isModule ? "module" : "resource",
      dir,
      path,
      source,
      count: typeof count === "number" ? count : null,
      notes,
      config,
    });
  }
  const known = new Set(drafts.keys());
  const resources = [...drafts.values()].map((r) => ({
    ...r,
    refs: targetsOf(dir, r.config, known).filter((id) => id !== r.id),
  }));
  return { resources, dataSources };
}
