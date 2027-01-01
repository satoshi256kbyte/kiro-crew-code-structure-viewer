import { isSensitivePath } from "./change-tree";
import { readChanges, selectBranch } from "./change-tree-service";
import { EMPTY_SETTINGS, buildCatalog, type KeywordSettings } from "./keyword-settings";
import { combineCounts, countKeywords, sumCounts, type KeywordCount } from "./keywords";
import { mapLimit } from "./map-limit";
import { languageOfPath } from "./metric-catalog";
import type { Language } from "./metrics";
import type { GitPort } from "./ports";

/** 1 ファイルの文字数の上限。超えたら、数えない。 */
export const MAX_SOURCE = 1_000_000;
/** 調べる、変更したファイルの数の上限(パスの順の先頭から)。 */
export const MAX_FILES = 300;
const CONCURRENCY = 8;

export interface FileKeywords {
  readonly path: string;
  readonly language: Language;
  readonly keywords: readonly KeywordCount[];
}

export interface KeywordsResponse {
  readonly branch: string | null;
  readonly base: string | null;
  readonly files: readonly FileKeywords[];
  readonly summary: readonly KeywordCount[];
  readonly notes: { readonly truncated: boolean; readonly unreadableFiles: number };
}

export type KeywordsResult =
  { ok: true; value: KeywordsResponse } | { ok: false; error: "unknown-branch" };

const NO_NOTES = { truncated: false, unreadableFiles: 0 } as const;

type FileResult = { kind: "unreadable" } | { kind: "counted"; file: FileKeywords };

/**
 * 選んだブランチの、変更したファイルの、注意キーワードの数と、基準からの増減を返す。文字を読んで数えるだけで、対象のコードは動かさない。
 * 読むパスは、変更ツリーにあるものだけ。秘密と、文字でないファイル、対応しない言語は、読まない。
 */
export async function loadKeywords(
  git: GitPort,
  requestedRef: string | undefined,
  settings: KeywordSettings = EMPTY_SETTINGS,
): Promise<KeywordsResult> {
  // 数える一覧は、編集を反映したものを 1 度だけ作り、基準と選んだブランチの、どちらにも使う
  const catalog = buildCatalog(settings);
  const selected = await selectBranch(git, requestedRef);
  if (!selected.ok) return selected;
  const { base, branch } = selected;
  if (branch === null || base === null) {
    return { ok: true, value: { branch, base, files: [], summary: [], notes: NO_NOTES } };
  }

  const changes = await readChanges(git, base, branch);
  const targets = changes
    .filter((c) => c.additions !== null && !isSensitivePath(c.path))
    .flatMap((c) => {
      const language = languageOfPath(c.path);
      return language === null ? [] : [{ change: c, language }];
    })
    .sort((a, b) => (a.change.path < b.change.path ? -1 : a.change.path > b.change.path ? 1 : 0));
  const files = targets.slice(0, MAX_FILES);

  const results = await mapLimit(
    files,
    CONCURRENCY,
    async ({ change, language }): Promise<FileResult> => {
      // 追加したファイルの基準と、削除したファイルの先頭は、読まず、0 として数える
      const [headText, baseText] = await Promise.all([
        change.status === "deleted" ? "" : git.readBranchFile(branch, change.path),
        change.status === "added" ? "" : git.readBaseFile(base, branch, change.path),
      ]);
      if (
        headText === null ||
        baseText === null ||
        headText.length > MAX_SOURCE ||
        baseText.length > MAX_SOURCE
      ) {
        return { kind: "unreadable" };
      }
      const keywords = combineCounts(
        countKeywords(language, headText, catalog),
        countKeywords(language, baseText, catalog),
        catalog,
      );
      return { kind: "counted", file: { path: change.path, language, keywords } };
    },
  );

  const counted: FileKeywords[] = [];
  let unreadable = 0;
  for (const r of results) {
    if (r.kind === "unreadable") unreadable += 1;
    else if (r.file.keywords.length > 0) counted.push(r.file);
  }
  return {
    ok: true,
    value: {
      branch,
      base,
      files: counted,
      summary: sumCounts(
        counted.map((f) => f.keywords),
        catalog,
      ),
      notes: { truncated: targets.length > MAX_FILES, unreadableFiles: unreadable },
    },
  };
}
