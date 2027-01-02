import { isSensitivePath } from "./change-tree";
import { readChanges, selectBranch } from "./change-tree-service";
import {
  buildIacDiagram,
  type DiagramEdge,
  type DiagramResource,
  type IacDiagram,
} from "./iac-diagram";
import type { HclDocument, IacResource } from "./iac-model";
import { dirOf, isTerraformPath, isTerraformSecretPath } from "./iac-paths";
import { resolveFolder } from "./iac-resolve";
import { mapLimit } from "./map-limit";
import type { GitPort, HclParserPort, TreeListPort } from "./ports";

/** 1 ファイルの文字数の上限。超えたら、読まない。 */
const MAX_SOURCE = 1_000_000;
/** 読む、変更したファイルの数の上限。 */
const MAX_FILES = 300;
/** 読む、フォルダーの数の上限。 */
const MAX_FOLDERS = 20;
/** 1 つのフォルダーで読む、変更のないファイルの数の上限。 */
const MAX_UNCHANGED_FILES = 50;
const CONCURRENCY = 8;

export interface IacDiagramNotes {
  readonly unreadableFiles: number;
  readonly secretFiles: number;
  readonly truncated: boolean;
  readonly unresolvedResources: number;
  readonly dataSources: number;
}

export interface IacDiagramResponse {
  readonly branch: string | null;
  readonly base: string | null;
  readonly resources: readonly DiagramResource[];
  readonly edges: readonly DiagramEdge[];
  readonly summary: IacDiagram["summary"];
  readonly notes: IacDiagramNotes;
}

export type IacDiagramResult =
  { ok: true; value: IacDiagramResponse } | { ok: false; error: "unknown-branch" };

const EMPTY: Pick<IacDiagramResponse, "resources" | "edges" | "summary"> = {
  resources: [],
  edges: [],
  summary: { permissionWidened: 0, networkWidened: 0 },
};
const NO_NOTES: IacDiagramNotes = {
  unreadableFiles: 0,
  secretFiles: 0,
  truncated: false,
  unresolvedResources: 0,
  dataSources: 0,
};

/** ファイルの文字を読んで、ブロックにする。ファイルがない、大きすぎる、読み取れないときは null。 */
async function parseFile(
  parser: HclParserPort,
  path: string,
  read: Promise<string | null>,
): Promise<HclDocument | null> {
  const source = await read;
  if (source === null || source.length > MAX_SOURCE) return null;
  return parser.parse(path, source);
}

interface FileJob {
  readonly path: string;
  readonly dir: string;
  readonly before: boolean;
  readonly after: boolean;
  /** 変更のないファイル: 前と後が同じなので、先頭から 1 度だけ読む。 */
  readonly same: boolean;
}

type FileResult =
  | { kind: "unreadable" }
  | { kind: "ok"; job: FileJob; before: HclDocument | null; after: HclDocument | null };

/** 読んでよい、そのフォルダー直下の Terraform のファイル。 */
const inFolder = (files: readonly string[], dir: string): string[] =>
  files.filter(
    (p) =>
      dirOf(p) === dir && isTerraformPath(p) && !isTerraformSecretPath(p) && !isSensitivePath(p),
  );

/**
 * 選んだブランチの、変更した Terraform のファイルの、リソースと、その関係を返す。`terraform` も、対象のコードも動かさない。
 * 読むパスは、変更ツリーにあるものと、`git ls-tree` が返した、同じフォルダーの Terraform のファイルだけ。
 * 秘密を含みうるファイル(`.tfstate`、`.tfvars`)と、鍵や認証情報のファイルは、読まない。
 */
export async function loadIacDiagram(
  git: GitPort,
  tree: TreeListPort,
  parser: HclParserPort,
  requestedRef: string | undefined,
): Promise<IacDiagramResult> {
  const selected = await selectBranch(git, requestedRef);
  if (!selected.ok) return selected;
  const { base, branch } = selected;
  if (branch === null || base === null) {
    return { ok: true, value: { branch, base, ...EMPTY, notes: NO_NOTES } };
  }

  const changes = await readChanges(git, base, branch);
  const secretFiles = changes.filter((c) => isTerraformSecretPath(c.path)).length;
  const terraform = changes.filter(
    (c) => isTerraformPath(c.path) && !isTerraformSecretPath(c.path) && !isSensitivePath(c.path),
  );
  if (terraform.length === 0) {
    return { ok: true, value: { branch, base, ...EMPTY, notes: { ...NO_NOTES, secretFiles } } };
  }

  // 読む量を絞る: 変更したファイルは 300、フォルダーは 20 まで。読まなかった分は、読めないファイルに入れる
  const targets = terraform.slice(0, MAX_FILES);
  const folders = [...new Set(targets.map((c) => dirOf(c.path)))].sort().slice(0, MAX_FOLDERS);
  const folderSet = new Set(folders);
  const inScope = targets.filter((c) => folderSet.has(dirOf(c.path)));
  let unreadable = terraform.length - inScope.length;

  const [branchFiles, baseFiles] = await Promise.all([
    tree.listBranchFiles(branch),
    tree.listBaseFiles(base, branch),
  ]);
  const changedPaths = new Set(inScope.map((c) => c.path));
  const jobs: FileJob[] = inScope.map((c) => ({
    path: c.path,
    dir: dirOf(c.path),
    before: c.status !== "added",
    after: c.status !== "deleted",
    same: false,
  }));
  for (const dir of folders) {
    const there = new Set(inFolder(baseFiles, dir));
    const unchanged = inFolder(branchFiles, dir)
      .filter((p) => there.has(p) && !changedPaths.has(p))
      .sort()
      .slice(0, MAX_UNCHANGED_FILES);
    for (const path of unchanged) jobs.push({ path, dir, before: true, after: true, same: true });
  }

  const results = await mapLimit(jobs, CONCURRENCY, async (job): Promise<FileResult> => {
    const [before, after] = await Promise.all([
      job.before && !job.same
        ? parseFile(parser, job.path, git.readBaseFile(base, branch, job.path))
        : null,
      job.after ? parseFile(parser, job.path, git.readBranchFile(branch, job.path)) : null,
    ]);
    // 読めない側が 1 つでもあれば、前後の比べが狂うので、ファイルごと、どちらの側でも使わない
    if ((job.before && !job.same && before === null) || (job.after && after === null)) {
      return { kind: "unreadable" };
    }
    return { kind: "ok", job, before: job.same ? after : before, after };
  });

  const documents = (dir: string, side: "before" | "after") =>
    results.flatMap((r) => {
      if (r.kind !== "ok" || r.job.dir !== dir) return [];
      const document = r[side];
      return document === null ? [] : [{ path: r.job.path, document }];
    });
  const beforeResources: IacResource[] = [];
  const afterResources: IacResource[] = [];
  let dataSources = 0;
  for (const dir of folders) {
    beforeResources.push(...resolveFolder(dir, documents(dir, "before")).resources);
    const head = resolveFolder(dir, documents(dir, "after"));
    afterResources.push(...head.resources);
    dataSources += head.dataSources;
  }
  unreadable += results.filter((r) => r.kind === "unreadable").length;

  const diagram = buildIacDiagram(beforeResources, afterResources, changedPaths);
  return {
    ok: true,
    value: {
      branch,
      base,
      resources: diagram.resources,
      edges: diagram.edges,
      summary: diagram.summary,
      notes: {
        unreadableFiles: unreadable,
        secretFiles,
        truncated: diagram.truncated,
        unresolvedResources: diagram.unresolvedResources,
        dataSources,
      },
    },
  };
}
