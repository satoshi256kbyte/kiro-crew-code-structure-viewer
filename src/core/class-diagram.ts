// クラスの状態と、クラスどうしの関係を決める。ここには、git の起動も、ファイルの読み書きも、構文の解析もない。
import type { ClassKind, ParsedClass } from "./ports";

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
  readonly state: ClassState;
  /** 変更のないファイルから、関係をたどって足したクラス。ここから出る関係は、たどらない。 */
  readonly external: boolean;
}

export interface DiagramClass {
  readonly id: string;
  readonly name: string;
  readonly kind: ClassKind;
  readonly path: string;
  readonly language: string;
  readonly status: ClassState;
  readonly methods: readonly string[];
  readonly moreMethods: number;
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
): { parsed: ParsedClass; state: ClassState }[] {
  if (after === null) return (before ?? []).map((parsed) => ({ parsed, state: "deleted" }));
  if (before === null) return after.map((parsed) => ({ parsed, state: "added" }));
  const previous = new Map<string, ParsedClass>();
  for (const c of before) if (!previous.has(c.name)) previous.set(c.name, c);
  const out: { parsed: ParsedClass; state: ClassState }[] = after.map((parsed) => {
    const old = previous.get(parsed.name);
    if (old === undefined) return { parsed, state: "added" };
    return { parsed, state: old.digest === parsed.digest ? "unchanged" : "modified" };
  });
  const kept = new Set(after.map((c) => c.name));
  const removed = before.filter((c) => !kept.has(c.name));
  return [...out, ...removed.map((parsed) => ({ parsed, state: "deleted" as const }))];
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

/** 図の箱と線を作る。クラスは 200 まで。超えたら、先頭から残し、残ったクラスの間の線だけを返す。 */
export function buildDiagram(entries: readonly Entry[]): {
  classes: DiagramClass[];
  relations: Relation[];
  truncated: boolean;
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
  const add = (kind: Relation["kind"], from: Entry, name: string): void => {
    const target = resolve(byName, from, name);
    if (target === null || target === from) return;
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

  const kept = entries.slice(0, MAX_CLASSES);
  const keptIds = new Set(kept.map((e) => idOf.get(e)));
  return {
    classes: kept.map((e) => ({
      id: idOf.get(e) ?? "",
      name: e.parsed.name,
      kind: e.parsed.kind,
      path: e.path,
      language: e.language,
      status: e.state,
      methods: e.parsed.methods.slice(0, MAX_METHODS),
      moreMethods: Math.max(0, e.parsed.methods.length - MAX_METHODS),
    })),
    relations: relations.filter((r) => keptIds.has(r.from) && keptIds.has(r.to)),
    truncated: entries.length > MAX_CLASSES,
  };
}
