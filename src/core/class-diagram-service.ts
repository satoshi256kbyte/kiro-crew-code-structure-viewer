import { isSensitivePath } from "./change-tree";
import { readChanges, selectBranch } from "./change-tree-service";
import {
  buildDiagram,
  classStates,
  lookupNames,
  type DiagramClass,
  type Entry,
  type Relation,
} from "./class-diagram";
import type { ClassParserPort, GitPort, ParsedClass } from "./ports";

/** 1 ファイルの文字数の上限。超えたら、読まない。 */
const MAX_SOURCE = 1_000_000;
/** 読む、変更したファイルの数の上限。 */
const MAX_FILES = 300;
/** 読む、変更のないファイルの数の上限。 */
const MAX_EXTERNAL_FILES = 30;
const CONCURRENCY = 8;

export interface ClassDiagramNotes {
  readonly unsupportedFiles: number;
  readonly unreadableFiles: number;
  readonly truncated: boolean;
}

export interface ClassDiagramResponse {
  readonly branch: string | null;
  readonly base: string | null;
  readonly classes: readonly DiagramClass[];
  readonly relations: readonly Relation[];
  readonly notes: ClassDiagramNotes;
}

export type ClassDiagramResult =
  { ok: true; value: ClassDiagramResponse } | { ok: false; error: "unknown-branch" };

const NO_NOTES: ClassDiagramNotes = { unsupportedFiles: 0, unreadableFiles: 0, truncated: false };

/** 順番を守って、同時に動かす数を絞って、処理する。 */
async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const i = next;
      next += 1;
      const item = items[i];
      if (item === undefined) return;
      out[i] = await fn(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** ファイルの文字を読んで、クラスにする。ファイルがない、大きすぎる、読み取れないときは null。 */
async function parseFile(
  parser: ClassParserPort,
  path: string,
  read: Promise<string | null>,
): Promise<ParsedClass[] | null> {
  const source = await read;
  if (source === null || source.length > MAX_SOURCE) return null;
  return parser.parse(path, source);
}

type FileResult =
  | { kind: "skipped" }
  | { kind: "unsupported" }
  | { kind: "unreadable" }
  | { kind: "entries"; entries: Entry[]; baseEntries: Entry[] };

/**
 * 選んだブランチの、変更したファイルのクラスと、その関係を返す。対象のコードは、動かさない。
 * 読むパスは、変更ツリーにあるものと、`git grep` が返した、リポジトリの中のものだけ。秘密と、文字でないファイルは、読まない。
 */
export async function loadClassDiagram(
  git: GitPort,
  parser: ClassParserPort,
  requestedRef: string | undefined,
): Promise<ClassDiagramResult> {
  const selected = await selectBranch(git, requestedRef);
  if (!selected.ok) return selected;
  const { base, branch } = selected;
  if (branch === null || base === null) {
    return {
      ok: true,
      value: { branch, base, classes: [], relations: [], notes: NO_NOTES },
    };
  }

  const changes = await readChanges(git, base, branch);
  const targets = changes.slice(0, MAX_FILES);
  let unreadable = changes.length - targets.length;
  let unsupported = 0;

  const results = await mapLimit(targets, CONCURRENCY, async (change): Promise<FileResult> => {
    if (isSensitivePath(change.path) || change.additions === null) return { kind: "skipped" };
    const language = parser.languageOf(change.path);
    if (language === null) return { kind: "unsupported" };
    const [before, after] = await Promise.all([
      change.status === "added"
        ? null
        : parseFile(parser, change.path, git.readBaseFile(base, branch, change.path)),
      change.status === "deleted"
        ? null
        : parseFile(parser, change.path, git.readBranchFile(branch, change.path)),
    ]);
    const unreadableBefore = change.status !== "added" && before === null;
    const unreadableAfter = change.status !== "deleted" && after === null;
    if (unreadableBefore || unreadableAfter) return { kind: "unreadable" };
    const entries = classStates(before, after).map(({ parsed, before: old, state }) => ({
      path: change.path,
      language,
      parsed,
      before: old,
      state,
      external: false,
    }));
    // 基準の集まり: 基準から分かれたところの、このファイルのクラス(解析は、状態を決めるために、すでにした)
    const baseEntries = (before ?? []).map((parsed) => ({
      path: change.path,
      language,
      parsed,
      state: "unchanged" as const,
      external: false,
    }));
    return { kind: "entries", entries, baseEntries };
  });

  const entries: Entry[] = [];
  const baseEntries: Entry[] = [];
  for (const r of results) {
    if (r.kind === "unsupported") unsupported += 1;
    else if (r.kind === "unreadable") unreadable += 1;
    else if (r.kind === "entries") {
      entries.push(...r.entries);
      baseEntries.push(...r.baseEntries);
    }
  }

  const changed = new Set(changes.map((c) => c.path));
  /** 変更のないファイルから、探した名前のクラスを、外部として足す。 */
  const addExternal = async (
    target: Entry[],
    wanted: string[],
    find: () => Promise<string[]>,
    read: (path: string) => Promise<string | null>,
  ): Promise<void> => {
    if (wanted.length === 0) return;
    const found = (await find()).filter(
      (p) => !changed.has(p) && !isSensitivePath(p) && parser.languageOf(p) !== null,
    );
    const names = new Set(wanted);
    const external = await mapLimit(
      found.slice(0, MAX_EXTERNAL_FILES),
      CONCURRENCY,
      async (path): Promise<Entry[]> => {
        const language = parser.languageOf(path) ?? "";
        const parsed = await parseFile(parser, path, read(path));
        return (parsed ?? [])
          .filter((c) => names.has(c.name))
          .map((c) => ({ path, language, parsed: c, state: "unchanged", external: true }));
      },
    );
    target.push(...external.flat());
  };
  const wanted = lookupNames(entries);
  const baseWanted = lookupNames(baseEntries);
  await Promise.all([
    addExternal(
      entries,
      wanted,
      () => git.findClassFiles(branch, wanted),
      (path) => git.readBranchFile(branch, path),
    ),
    addExternal(
      baseEntries,
      baseWanted,
      () => git.findBaseClassFiles(base, branch, baseWanted),
      (path) => git.readBaseFile(base, branch, path),
    ),
  ]);

  const { classes, relations, truncated } = buildDiagram(entries, baseEntries);
  return {
    ok: true,
    value: {
      branch,
      base,
      classes,
      relations,
      notes: { unsupportedFiles: unsupported, unreadableFiles: unreadable, truncated },
    },
  };
}
