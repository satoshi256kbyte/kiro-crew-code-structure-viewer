// クラスの状態と、クラスどうしの関係を決める。ここには、git の起動も、ファイルの読み書きも、構文の解析もない。
import type { ClassKind, ParsedClass, ParsedMethod } from "./ports";

export const MAX_CLASSES = 200;
export const MAX_METHODS = 20;
/** 変更のないファイルで探す名前の数の上限。 */
const MAX_LOOKUP_NAMES = 100;

export type ClassState = "added" | "modified" | "deleted" | "unchanged";

/** 図に出すクラス 1 つ。ファイルのパスと、言語と、状態が付く。 */
export interface Entry {
  readonly path: string;
  readonly language: string;
  readonly parsed: ParsedClass;
  /** 更新のクラスの、基準から分かれたところの中身。メソッドの突き合わせに使う。ないときは null(または、なし)。 */
  readonly before?: ParsedClass | null;
  readonly state: ClassState;
  /** 変更のないファイルから、関係をたどって足したクラス。ここから出る関係は、たどらない。 */
  readonly external: boolean;
}

/** 箱の中のメソッド 1 つ。状態は、クラスと同じ名前を使う。 */
export interface DiagramMethod {
  readonly name: string;
  readonly status: ClassState;
}

export interface DiagramClass {
  readonly id: string;
  readonly name: string;
  readonly kind: ClassKind;
  readonly path: string;
  readonly language: string;
  readonly status: ClassState;
  readonly methods: readonly DiagramMethod[];
  readonly moreMethods: number;
  /** 結合度。そのクラスから出る線(継承と利用)の、重ならない相手の数。変更のないファイルから足したクラスは null。 */
  readonly coupling: number | null;
  /** 基準から分かれたところの、同じ id のクラスの結合度。基準にない(追加、削除、外部)ときと、数えられないときは null。 */
  readonly baseCoupling: number | null;
}

export interface Relation {
  readonly kind: "inherits" | "uses";
  readonly from: string;
  readonly to: string;
}

/**
 * 1 つのファイルの、前と後のクラスを、名前で突き合わせて、状態を決める。
 * 前が null なら追加のファイル、後が null なら削除のファイル。
 */
export function classStates(
  before: readonly ParsedClass[] | null,
  after: readonly ParsedClass[] | null,
): { parsed: ParsedClass; before: ParsedClass | null; state: ClassState }[] {
  if (after === null)
    return (before ?? []).map((parsed) => ({ parsed, before: null, state: "deleted" }));
  if (before === null) return after.map((parsed) => ({ parsed, before: null, state: "added" }));
  const previous = new Map<string, ParsedClass>();
  for (const c of before) if (!previous.has(c.name)) previous.set(c.name, c);
  const out: { parsed: ParsedClass; before: ParsedClass | null; state: ClassState }[] = after.map(
    (parsed) => {
      const old = previous.get(parsed.name);
      if (old === undefined) return { parsed, before: null, state: "added" };
      return {
        parsed,
        before: old,
        state: old.digest === parsed.digest ? "unchanged" : "modified",
      };
    },
  );
  const kept = new Set(after.map((c) => c.name));
  const removed = before.filter((c) => !kept.has(c.name));
  return [
    ...out,
    ...removed.map((parsed) => ({ parsed, before: null, state: "deleted" as const })),
  ];
}

/**
 * 名前に当たるクラスを決める。削除したクラスからは、追加したクラスを除き、それ以外からは、削除したクラスを除く。
 * 同じファイルにあればそれ、なければ、1 つに決まるときだけ。決まらなければ null。
 */
function resolve(
  byName: ReadonlyMap<string, readonly Entry[]>,
  source: Entry,
  name: string,
): Entry | null {
  const skip = source.state === "deleted" ? "added" : "deleted";
  const pool = (byName.get(name) ?? []).filter((e) => e.state !== skip);
  const sameFile = pool.find((e) => e.path === source.path);
  if (sameFile !== undefined) return sameFile;
  return pool.length === 1 ? (pool[0] ?? null) : null;
}

/** 同じ名前の中の、書かれた順の番号を付けた鍵。 */
function keyed(methods: readonly ParsedMethod[]): Map<string, ParsedMethod> {
  const seen = new Map<string, number>();
  const out = new Map<string, ParsedMethod>();
  for (const m of methods) {
    const n = seen.get(m.name) ?? 0;
    seen.set(m.name, n + 1);
    out.set(`${m.name}\0${String(n)}`, m);
  }
  return out;
}

/**
 * 更新のクラスの、前と後のメソッドを、(名前、同じ名前の中の番号)で突き合わせる。
 * 並びは、追加と更新(後の順)、削除(前の順)、変更なし(後の順)。
 */
export function diffMethods(
  before: readonly ParsedMethod[],
  after: readonly ParsedMethod[],
): DiagramMethod[] {
  const previous = keyed(before);
  const current = keyed(after);
  const changed: DiagramMethod[] = [];
  const same: DiagramMethod[] = [];
  for (const [key, m] of current) {
    const old = previous.get(key);
    if (old === undefined) changed.push({ name: m.name, status: "added" });
    else if (old.digest !== m.digest) changed.push({ name: m.name, status: "modified" });
    else same.push({ name: m.name, status: "unchanged" });
  }
  const deleted: DiagramMethod[] = [];
  for (const [key, m] of previous) {
    if (!current.has(key)) deleted.push({ name: m.name, status: "deleted" });
  }
  return [...changed, ...deleted, ...same];
}

/** 箱に出すメソッド。更新のクラスだけ、前と突き合わせる。ほかは、すべて変更なし(書かれた順)。 */
function boxMethods(e: Entry): DiagramMethod[] {
  if (e.state === "modified" && e.before !== undefined && e.before !== null) {
    return diffMethods(e.before.methods, e.parsed.methods);
  }
  return e.parsed.methods.map((m) => ({ name: m.name, status: "unchanged" as const }));
}

const IDENTIFIER = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;
const CLASS_LIKE = /^(\p{Lu}|\P{ASCII})/u;

/**
 * 変更のないファイルで探す名前。変更したファイルのクラスが参照する名前のうち、図にまだないもの。
 * 識別子の形で、大文字か、ASCII 以外の文字で始まるものだけ(検索に渡すので、形を限る。constitution II)。
 */
export function lookupNames(entries: readonly Entry[]): string[] {
  const known = new Set(entries.map((e) => e.parsed.name));
  const names = new Set<string>();
  for (const e of entries) {
    if (e.external) continue;
    for (const name of [...e.parsed.bases, ...e.parsed.uses]) {
      if (!known.has(name) && IDENTIFIER.test(name) && CLASS_LIKE.test(name)) names.add(name);
    }
  }
  return [...names].slice(0, MAX_LOOKUP_NAMES);
}

/** 図の箱と線の元になる、id と、線と、クラスごとの重ならない相手。 */
function linkEntries(entries: readonly Entry[]): {
  idOf: Map<Entry, string>;
  relations: Relation[];
  partners: Map<Entry, Set<Entry>>;
} {
  const seen = new Map<string, number>();
  const ids = entries.map((e) => {
    const base = `${e.path}#${e.parsed.name}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base}#${String(count)}`;
  });
  const idOf = new Map(entries.map((e, i) => [e, ids[i] ?? ""]));

  const byName = new Map<string, Entry[]>();
  for (const e of entries) {
    const same = byName.get(e.parsed.name);
    if (same === undefined) byName.set(e.parsed.name, [e]);
    else same.push(e);
  }

  const relations: Relation[] = [];
  const paired = new Set<string>();
  // 結合度は、200 を超えて省くクラスへの線も数える(省いても、依存は消えない)
  const partners = new Map<Entry, Set<Entry>>();
  const add = (kind: Relation["kind"], from: Entry, name: string): void => {
    const target = resolve(byName, from, name);
    if (target === null || target === from) return;
    const known = partners.get(from);
    if (known === undefined) partners.set(from, new Set([target]));
    else known.add(target);
    const a = idOf.get(from) ?? "";
    const b = idOf.get(target) ?? "";
    if (paired.has(`${a}\0${b}`)) return;
    paired.add(`${a}\0${b}`);
    relations.push({ kind, from: a, to: b });
  };
  for (const e of entries) {
    if (e.external) continue;
    for (const name of e.parsed.bases) add("inherits", e, name);
    for (const name of e.parsed.uses) add("uses", e, name);
  }
  return { idOf, relations, partners };
}

/**
 * 基準から分かれたところの、クラスの集まりから、id ごとの結合度を返す(数え方は、選んだブランチと同じ)。
 * 変更のないファイルから足したクラス(外部)は、表に入れない。200 を超える省きは、当てはめない。
 */
export function baseCouplings(entries: readonly Entry[]): Map<string, number> {
  const { idOf, partners } = linkEntries(entries);
  const out = new Map<string, number>();
  for (const e of entries) {
    if (!e.external) out.set(idOf.get(e) ?? "", partners.get(e)?.size ?? 0);
  }
  return out;
}

/**
 * 図の箱と線を作る。クラスは 200 まで。超えたら、先頭から残し、残ったクラスの間の線だけを返す。
 * 基準の集まりを渡すと、更新と変更なしのクラスに、基準の結合度(同じ id のもの)を付ける。
 */
export function buildDiagram(
  entries: readonly Entry[],
  baseEntries: readonly Entry[] = [],
): {
  classes: DiagramClass[];
  relations: Relation[];
  truncated: boolean;
} {
  const { idOf, relations, partners } = linkEntries(entries);
  const baseTable = baseCouplings(baseEntries);

  const kept = entries.slice(0, MAX_CLASSES);
  const keptIds = new Set(kept.map((e) => idOf.get(e)));
  return {
    classes: kept.map((e) => {
      const methods = boxMethods(e);
      const id = idOf.get(e) ?? "";
      const comparable = !e.external && (e.state === "modified" || e.state === "unchanged");
      return {
        id,
        name: e.parsed.name,
        kind: e.parsed.kind,
        path: e.path,
        language: e.language,
        status: e.state,
        methods: methods.slice(0, MAX_METHODS),
        moreMethods: Math.max(0, methods.length - MAX_METHODS),
        coupling: e.external ? null : (partners.get(e)?.size ?? 0),
        baseCoupling: comparable ? (baseTable.get(id) ?? null) : null,
      };
    }),
    relations: relations.filter((r) => keptIds.has(r.from) && keptIds.has(r.to)),
    truncated: entries.length > MAX_CLASSES,
  };
}
