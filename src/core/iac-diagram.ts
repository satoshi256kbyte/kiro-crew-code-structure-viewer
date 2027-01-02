// 前と後のリソースの集まりを比べて、図に出すリソース、線、権限と通信経路の変化を決める。
// ここには、git の起動も、ファイルの読み書きも、構文の解析もない。
import { HclRef, HclUnresolved, type IacNote, type IacResource, type IacValue } from "./iac-model";
import { grantsOf, scoreOf, type Grant, type GrantCategory } from "./iac-rules";

export const MAX_RESOURCES = 200;
export const MAX_CHANGES = 50;
/** 画面に出す、決めごとの説明の数の上限。 */
const MAX_REASONS = 5;

export type ResourceState = "added" | "modified" | "deleted" | "unchanged";

export interface ResourceChange {
  readonly name: string;
  readonly before: string | null;
  readonly after: string | null;
  /** 秘密らしい設定で、値を伏せたとき true。 */
  readonly hidden: boolean;
}

export interface ResourceMark {
  readonly category: GrantCategory;
  readonly direction: "widened" | "narrowed";
  readonly tone: "red" | "yellow" | "green";
  readonly reasons: readonly string[];
}

export interface DiagramResource {
  readonly id: string;
  readonly type: string;
  readonly name: string;
  readonly kind: "resource" | "module";
  readonly dir: string;
  readonly path: string;
  readonly status: ResourceState;
  readonly source: string | null;
  readonly count: number | null;
  readonly notes: readonly IacNote[];
  readonly changes: readonly ResourceChange[];
  readonly moreChanges: number;
  readonly marks: readonly ResourceMark[];
}

export interface DiagramEdge {
  readonly from: string;
  readonly to: string;
}

export interface IacDiagram {
  readonly resources: readonly DiagramResource[];
  readonly edges: readonly DiagramEdge[];
  readonly summary: { readonly permissionWidened: number; readonly networkWidened: number };
  readonly truncated: boolean;
  readonly unresolvedResources: number;
}

/** 名前がこれに合う設定の、文字と数の値は、伏せる(constitution II)。 */
const SECRET_NAME =
  /pass(word)?|secret|token|api[_-]?key|private[_-]?key|access[_-]?key|credential/i;

interface Entry {
  readonly name: string;
  readonly text: string;
  /** 文字、数、真偽(参照と未解決でない)。 */
  readonly literal: boolean;
}

const isPrimitive = (v: IacValue): boolean =>
  v === null || typeof v !== "object" || v instanceof HclRef || v instanceof HclUnresolved;

function primitiveText(v: IacValue): string {
  if (v instanceof HclRef) return v.path;
  if (v instanceof HclUnresolved) return `(未解決) ${v.text}`;
  return typeof v === "string" ? v : JSON.stringify(v);
}

/** 設定を、`a.b`、`a[0].b` の名前の一覧に平らにする。一覧のすべてが単純な値のときは、`["a","b"]` の文字 1 つ。 */
export function flattenConfig(config: { readonly [key: string]: IacValue }): Entry[] {
  const out: Entry[] = [];
  const walk = (name: string, v: IacValue): void => {
    if (Array.isArray(v)) {
      if (v.every(isPrimitive)) {
        const items = v.map((item: IacValue) =>
          item === null || typeof item !== "object" ? item : primitiveText(item),
        );
        out.push({
          name,
          text: JSON.stringify(items),
          literal: v.every((item: IacValue) => item === null || typeof item !== "object"),
        });
      } else {
        v.forEach((item: IacValue, i) => {
          walk(`${name}[${String(i)}]`, item);
        });
      }
    } else if (v !== null && typeof v === "object" && !isPrimitive(v)) {
      const entries = Object.entries(v as { [key: string]: IacValue });
      if (entries.length === 0) out.push({ name, text: "{}", literal: true });
      for (const [key, item] of entries) walk(`${name}.${key}`, item);
    } else {
      out.push({ name, text: primitiveText(v), literal: v === null || typeof v !== "object" });
    }
  };
  for (const [key, v] of Object.entries(config)) walk(key, v);
  return out;
}

function changesOf(
  before: IacResource | undefined,
  after: IacResource | undefined,
): { changes: ResourceChange[]; more: number } {
  const was = new Map(flattenConfig(before?.config ?? {}).map((e) => [e.name, e] as const));
  const now = new Map(flattenConfig(after?.config ?? {}).map((e) => [e.name, e] as const));
  const names = [...new Set([...now.keys(), ...was.keys()])];
  const all: ResourceChange[] = [];
  for (const name of names) {
    const b = was.get(name);
    const a = now.get(name);
    if (b?.text === a?.text) continue;
    const hidden = SECRET_NAME.test(name) && ((a?.literal ?? false) || (b?.literal ?? false));
    all.push({
      name,
      before: hidden ? null : (b?.text ?? null),
      after: hidden ? null : (a?.text ?? null),
      hidden,
    });
  }
  return { changes: all.slice(0, MAX_CHANGES), more: Math.max(0, all.length - MAX_CHANGES) };
}

const sameConfig = (a: IacResource, b: IacResource): boolean => {
  const x = flattenConfig(a.config);
  const y = flattenConfig(b.config);
  return (
    x.length === y.length &&
    x.every((e, i) => {
      const other = y[i];
      return other !== undefined && e.name === other.name && e.text === other.text;
    })
  );
};

/** 前と後の決めごとから、カテゴリごとの印を決める。 */
function marksOf(before: IacResource | undefined, after: IacResource | undefined): ResourceMark[] {
  const type = (after ?? before)?.type ?? "";
  const was = grantsOf(type, before === undefined ? null : before.config);
  const now = grantsOf(type, after === undefined ? null : after.config);
  const out: ResourceMark[] = [];
  for (const category of ["permission", "network"] as const) {
    const b = was.filter((g) => g.category === category);
    const a = now.filter((g) => g.category === category);
    const bs = scoreOf(b);
    const as = scoreOf(a);
    if (as === bs) continue;
    const keys = (list: readonly Grant[]): Set<string> => new Set(list.map((g) => g.key));
    if (as > bs) {
      const had = keys(b);
      const reasons = a.filter((g) => !had.has(g.key)).map((g) => `${g.label}が増えた`);
      out.push({
        category,
        direction: "widened",
        tone: "red",
        reasons: reasons.slice(0, MAX_REASONS),
      });
    } else {
      const has = keys(a);
      const reasons = b.filter((g) => !has.has(g.key)).map((g) => `${g.label}が減った`);
      out.push({
        category,
        direction: "narrowed",
        tone: as > 0 ? "yellow" : "green",
        reasons: reasons.slice(0, MAX_REASONS),
      });
    }
  }
  return out;
}

/**
 * `before` は基準から分かれたところ、`after` は選んだブランチの先頭のリソース。
 * `changedPaths` は、変更したファイルのパス(変更したファイルの中の、変わっていないリソースを、灰色で出すため)。
 */
export function buildIacDiagram(
  before: readonly IacResource[],
  after: readonly IacResource[],
  changedPaths: ReadonlySet<string>,
): IacDiagram {
  const was = new Map(before.map((r) => [r.id, r] as const));
  const now = new Map(after.map((r) => [r.id, r] as const));
  const ids = [...now.keys(), ...[...was.keys()].filter((id) => !now.has(id))];

  const stateOf = (id: string): ResourceState => {
    const b = was.get(id);
    const a = now.get(id);
    if (b === undefined) return "added";
    if (a === undefined) return "deleted";
    return sameConfig(a, b) ? "unchanged" : "modified";
  };
  const states = new Map(ids.map((id) => [id, stateOf(id)] as const));
  const current = (id: string): IacResource | undefined => now.get(id) ?? was.get(id);
  const changed = ids.filter((id) => states.get(id) !== "unchanged");
  const inChangedFile = ids.filter(
    (id) => states.get(id) === "unchanged" && changedPaths.has(current(id)?.path ?? ""),
  );
  // 変更のないファイルのリソースは、変更したリソースが指すものだけ(1 段)
  const wanted = new Set(changed.flatMap((id) => current(id)?.refs ?? []));
  const external = ids.filter(
    (id) => states.get(id) === "unchanged" && !inChangedFile.includes(id) && wanted.has(id),
  );
  const ordered = [...changed, ...inChangedFile, ...external];
  const kept = ordered.slice(0, MAX_RESOURCES);
  const keptSet = new Set(kept);
  const externalSet = new Set(external);

  const resources: DiagramResource[] = [];
  let permissionWidened = 0;
  let networkWidened = 0;
  for (const id of ids) {
    const status = states.get(id) ?? "unchanged";
    if (status === "unchanged") continue;
    const marks = marksOf(was.get(id), now.get(id));
    if (marks.some((m) => m.category === "permission" && m.direction === "widened")) {
      permissionWidened += 1;
    }
    if (marks.some((m) => m.category === "network" && m.direction === "widened")) {
      networkWidened += 1;
    }
  }
  for (const id of kept) {
    const r = current(id);
    if (r === undefined) continue;
    const status = states.get(id) ?? "unchanged";
    const { changes, more } =
      status === "unchanged"
        ? { changes: [], more: 0 }
        : changesOf(
            status === "added" ? undefined : was.get(id),
            status === "deleted" ? undefined : now.get(id),
          );
    resources.push({
      id,
      type: r.type,
      name: r.name,
      kind: r.kind,
      dir: r.dir,
      path: r.path,
      status,
      source: r.source,
      count: r.count,
      notes: r.notes,
      changes,
      moreChanges: more,
      marks: status === "unchanged" ? [] : marksOf(was.get(id), now.get(id)),
    });
  }

  const edges: DiagramEdge[] = [];
  for (const id of kept) {
    // 変更のないファイルから足したリソースから出る線は、たどらない
    if (externalSet.has(id)) continue;
    for (const to of current(id)?.refs ?? []) {
      if (to !== id && keptSet.has(to)) edges.push({ from: id, to });
    }
  }

  return {
    resources,
    edges,
    summary: { permissionWidened, networkWidened },
    truncated: ordered.length > MAX_RESOURCES,
    unresolvedResources: resources.filter((r) => r.notes.length > 0).length,
  };
}
