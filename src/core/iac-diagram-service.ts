import { judgeCdkOut } from "./cdk-freshness";
import { isSensitivePath } from "./change-tree";
import type { CdkOutStale } from "./freshness";
import { readChanges, selectBranch } from "./change-tree-service";
import {
  buildIacDiagram,
  type DiagramEdge,
  type DiagramResource,
  type IacDiagram,
} from "./iac-diagram";
import { readTemplate } from "./cfn-read";
import { IAC_SOURCES, type HclDocument, type IacResource, type IacSource } from "./iac-model";
import {
  cdkOutDir,
  cdkOutDirOfTemplate,
  dirOf,
  isCdkJsonPath,
  isTemplateCandidatePath,
  isTerraformPath,
  isTerraformSecretPath,
  looksLikeTemplate,
} from "./iac-paths";
import { resolveFolder } from "./iac-resolve";
import { mapLimit } from "./map-limit";
import type {
  FreshnessOptions,
  GitPort,
  HclParserPort,
  TemplateParserPort,
  TreeListPort,
  WorkListPort,
  WorkTreePort,
} from "./ports";

/** 1 ファイルの文字数の上限。超えたら、読まない。 */
const MAX_SOURCE = 1_000_000;
/** 読む、変更したファイルの数の上限。 */
const MAX_FILES = 300;
/** 読む、フォルダーの数の上限。 */
const MAX_FOLDERS = 20;
/** 1 つのフォルダーで読む、変更のないファイルの数の上限。 */
const MAX_UNCHANGED_FILES = 50;
const CONCURRENCY = 8;
/** 読む、CDK のアプリ(`cdk.json` のあるフォルダー)の数の上限。 */
const MAX_APPS = 5;
/** 1 つの `cdk.out` で読む、テンプレートの数の上限。 */
const MAX_OUT_TEMPLATES = 50;

export interface IacDiagramNotes {
  readonly unreadableFiles: number;
  readonly secretFiles: number;
  readonly truncated: boolean;
  readonly unresolvedResources: number;
  readonly dataSources: number;
  /** CDK で、基準に `cdk.out` がなく、差を比べていないとき true。 */
  readonly baseMissing: boolean;
  /** CDK で、先頭の `cdk.out` がなかったフォルダー(リポジトリの直下は `.`)。 */
  readonly cdkOutMissing: readonly string[];
  /** CDK で、先頭の `cdk.out` が、アプリのコードの変更より前に作られたようなフォルダー(古いかもしれない。推測)。 */
  readonly cdkOutStale: readonly CdkOutStale[];
}

export interface IacDiagramResponse {
  readonly branch: string | null;
  readonly base: string | null;
  /** 返した形式。この差に、IaC がないときは null。 */
  readonly source: IacSource | null;
  /** この差にある形式。 */
  readonly sources: readonly IacSource[];
  readonly resources: readonly DiagramResource[];
  readonly edges: readonly DiagramEdge[];
  readonly summary: IacDiagram["summary"];
  readonly notes: IacDiagramNotes;
}

export type IacDiagramResult =
  | { ok: true; value: IacDiagramResponse }
  | { ok: false; error: "unknown-branch" | "unknown-source" };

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
  baseMissing: false,
  cdkOutMissing: [],
  cdkOutStale: [],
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

interface Scope {
  readonly base: string;
  readonly branch: string;
  readonly branchFiles: readonly string[];
  readonly baseFiles: readonly string[];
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

/** 1 つの形式の、前と後のリソースと、読めなかった数。 */
interface Loaded {
  readonly before: readonly IacResource[];
  readonly after: readonly IacResource[];
  /** 変更したファイルのパス。その中の、変わっていないリソースも、灰色で出す。 */
  readonly changedPaths: ReadonlySet<string>;
  readonly unreadable: number;
  readonly dataSources: number;
  readonly baseMissing: boolean;
  readonly cdkOutMissing: readonly string[];
  readonly cdkOutStale: readonly CdkOutStale[];
}

const EMPTY_LOADED: Loaded = {
  before: [],
  after: [],
  changedPaths: new Set(),
  unreadable: 0,
  dataSources: 0,
  baseMissing: false,
  cdkOutMissing: [],
  cdkOutStale: [],
};

type Change = Awaited<ReturnType<typeof readChanges>>[number];

/** Terraform: 変更したファイルと、同じフォルダーの、変更のないファイルを読む。 */
async function readTerraform(
  git: GitPort,
  parser: HclParserPort,
  scope: Scope,
  terraform: readonly Change[],
): Promise<Loaded> {
  const { base, branch, branchFiles, baseFiles } = scope;
  // 読む量を絞る: 変更したファイルは 300、フォルダーは 20 まで。読まなかった分は、読めないファイルに入れる
  const targets = terraform.slice(0, MAX_FILES);
  const folders = [...new Set(targets.map((c) => dirOf(c.path)))].sort().slice(0, MAX_FOLDERS);
  const folderSet = new Set(folders);
  const inScope = targets.filter((c) => folderSet.has(dirOf(c.path)));
  let unreadable = terraform.length - inScope.length;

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
  const before: IacResource[] = [];
  const after: IacResource[] = [];
  let dataSources = 0;
  for (const dir of folders) {
    before.push(...resolveFolder(dir, documents(dir, "before")).resources);
    const head = resolveFolder(dir, documents(dir, "after"));
    after.push(...head.resources);
    dataSources += head.dataSources;
  }
  unreadable += results.filter((r) => r.kind === "unreadable").length;
  return { ...EMPTY_LOADED, before, after, changedPaths, unreadable, dataSources };
}

/** テンプレートの文字から、リソースを作る。`null` は読めない、`[]` はテンプレートでない。 */
function readTemplateText(
  parser: TemplateParserPort,
  naming: "cloudformation" | "cdk",
  path: string,
  text: string | null,
): IacResource[] | null {
  if (text === null || text.length > MAX_SOURCE) return null;
  const value = parser.parse(path, text);
  return value === null ? null : (readTemplate(path, value, naming) ?? []);
}

/** 変更したテンプレート 1 つの、前と後。どちらかが読めなければ、ファイルごと読めないものにする。 */
async function readTemplatePair(
  parser: TemplateParserPort,
  naming: "cloudformation" | "cdk",
  path: string,
  before: Promise<string | null> | null,
  after: Promise<string | null> | null,
): Promise<{ before: IacResource[]; after: IacResource[] } | null> {
  const [was, now] = await Promise.all([before, after]);
  const b = before === null ? [] : readTemplateText(parser, naming, path, was);
  const a = after === null ? [] : readTemplateText(parser, naming, path, now);
  return a === null || b === null ? null : { before: b, after: a };
}

/** 変更したテンプレートの候補の、読んだ結果。`pair` が null は、読めなかったもの。 */
interface TemplateRead {
  readonly path: string;
  readonly pair: { before: IacResource[]; after: IacResource[] } | null;
}

/**
 * CloudFormation: 拡張子で絞った、変更したファイルのうち、文字に印があるものを、前と後で読む。テンプレートは、1 つのファイルで完結する。
 * テンプレートだった(前か後に、リソースがある)ものと、読めなかったものだけを返す。ふつうのファイルは、返さない。
 */
async function readCloudFormation(
  git: GitPort,
  parser: TemplateParserPort,
  scope: Scope,
  candidates: readonly Change[],
): Promise<readonly TemplateRead[]> {
  const { base, branch } = scope;
  const found = await mapLimit(candidates, CONCURRENCY, async (c): Promise<TemplateRead[]> => {
    const head = c.status === "deleted" ? null : git.readBranchFile(branch, c.path);
    const was = c.status === "added" ? null : git.readBaseFile(base, branch, c.path);
    // 印がない文字は、読み取りにかけない(ふつうの JSON、YAML を、読み取りに回さない)
    const [headText, baseText] = await Promise.all([head, was]);
    const sample = headText ?? baseText;
    if (sample === null || !looksLikeTemplate(sample)) return [];
    const pair = await readTemplatePair(
      parser,
      "cloudformation",
      c.path,
      was === null ? null : Promise.resolve(baseText),
      head === null ? null : Promise.resolve(headText),
    );
    const isTemplate = pair === null || pair.before.length > 0 || pair.after.length > 0;
    return isTemplate ? [{ path: c.path, pair }] : [];
  });
  return found.flat();
}

function loadedFromTemplates(templates: readonly TemplateRead[]): Loaded {
  const ok = templates.flatMap((t) => (t.pair === null ? [] : [t.pair]));
  return {
    ...EMPTY_LOADED,
    before: ok.flatMap((p) => p.before),
    after: ok.flatMap((p) => p.after),
    changedPaths: new Set(templates.map((t) => t.path)),
    unreadable: templates.length - ok.length,
  };
}

interface CdkApp {
  readonly dir: string;
  readonly out: string;
}

interface Readers {
  readonly templateParser?: TemplateParserPort | undefined;
  readonly workTree?: (WorkTreePort & Partial<WorkListPort>) | undefined;
}

/** `cdk.json` のあるフォルダーと、変更にある `cdk.out` から、CDK のアプリを見つける(5 まで)。 */
async function findCdkApps(
  scope: Scope,
  changes: readonly Change[],
  readHead: (path: string) => Promise<string | null>,
): Promise<CdkApp[]> {
  const apps = new Map<string, CdkApp>();
  const jsonPaths = [...new Set(scope.branchFiles.filter(isCdkJsonPath))].sort().slice(0, MAX_APPS);
  for (const path of jsonPaths) {
    const dir = dirOf(path);
    let output: unknown = undefined;
    try {
      const text = await readHead(path);
      if (text !== null && text.length <= MAX_SOURCE) {
        output = (JSON.parse(text) as { output?: unknown } | null)?.output;
      }
    } catch {
      // 読めない `cdk.json` は、出力先が決まらない。既定の `cdk.out` を読む
    }
    const out = cdkOutDir(dir, output);
    apps.set(out, { dir, out });
  }
  // `cdk.json` のあるフォルダーは、`cdk.json` の出力先だけを読む。ない所の、コミットされた `cdk.out` は、変更から見つける
  const appDirs = new Set([...apps.values()].map((a) => a.dir));
  for (const change of changes) {
    const out = cdkOutDirOfTemplate(change.path);
    if (out !== null && !apps.has(out) && !appDirs.has(dirOf(out))) {
      apps.set(out, { dir: dirOf(out), out });
    }
  }
  return [...apps.values()].slice(0, MAX_APPS);
}

/** `<out>/<名前>.template.json`(`out` の直下だけ)。 */
const isTemplateIn = (out: string) => (path: string) =>
  path.startsWith(`${out}/`) &&
  path.endsWith(".template.json") &&
  !path.slice(out.length + 1).includes("/");

/** CDK: すでにある `cdk.out` の `*.template.json` を読む。`cdk synth` は、動かさない。 */
async function readCdk(
  git: GitPort,
  readers: Readers & { readonly templateParser: TemplateParserPort },
  scope: Scope,
  apps: readonly CdkApp[],
  checkedOut: boolean,
  freshness: { readonly options: FreshnessOptions; readonly changes: readonly Change[] },
): Promise<Loaded> {
  const { base, branch, branchFiles, baseFiles } = scope;
  const { templateParser: parser, workTree } = readers;
  const before: IacResource[] = [];
  const after: IacResource[] = [];
  const changedPaths = new Set<string>();
  const missing: string[] = [];
  const stale: CdkOutStale[] = [];
  let unreadable = 0;
  let baseMissing = false;
  for (const app of apps) {
    const committed = branchFiles.filter(isTemplateIn(app.out)).sort().slice(0, MAX_OUT_TEMPLATES);
    // 作業中のフォルダーで開かれているブランチは、作業中のフォルダーの `cdk.out` を先に読む
    const worked =
      checkedOut && workTree !== undefined
        ? ((await workTree.listWorkFiles?.(app.out)) ?? [])
            .filter((name) => name.endsWith(".template.json"))
            .slice(0, MAX_OUT_TEMPLATES)
            .map((name) => `${app.out}/${name}`)
        : [];
    const fromWork = worked.length > 0 ? workTree : undefined;
    const headPaths = fromWork === undefined ? committed : worked;
    if (headPaths.length === 0) {
      missing.push(app.dir === "" ? "." : app.dir);
      continue;
    }
    const basePaths = baseFiles.filter(isTemplateIn(app.out)).sort().slice(0, MAX_OUT_TEMPLATES);
    const late = await judgeCdkOut({
      options: freshness.options,
      branch,
      changes: freshness.changes,
      appDir: app.dir,
      out: app.out,
      templates: headPaths,
      fromWork: fromWork !== undefined,
    });
    if (late !== null) stale.push(late);
    const heads = await mapLimit(headPaths, CONCURRENCY, async (path) => ({
      path,
      resources: readTemplateText(
        parser,
        "cdk",
        path,
        fromWork === undefined
          ? await git.readBranchFile(branch, path)
          : await fromWork.readWorkFile(path),
      ),
    }));
    const bases = await mapLimit(basePaths, CONCURRENCY, async (path) => ({
      path,
      resources: readTemplateText(parser, "cdk", path, await git.readBaseFile(base, branch, path)),
    }));
    const headOk = heads.flatMap((h) => (h.resources === null ? [] : h.resources));
    unreadable += heads.filter((h) => h.resources === null).length;
    // 前後のどちらかが読めないファイルは、比べが狂うので、どちらの側でも使わない
    const unreadableBase = new Set(bases.filter((b) => b.resources === null).map((b) => b.path));
    const unreadableHead = new Set(heads.filter((h) => h.resources === null).map((h) => h.path));
    unreadable += unreadableBase.size;
    for (const h of heads) changedPaths.add(h.path);
    const usableHead = heads.flatMap((h) =>
      h.resources === null || unreadableBase.has(h.path) ? [] : h.resources,
    );
    const usableBase = bases.flatMap((b) =>
      b.resources === null || unreadableHead.has(b.path) ? [] : b.resources,
    );
    after.push(...usableHead);
    if (basePaths.length === 0) {
      // 比べる相手がない。全部を追加にすると、すべてが赤くなるので、比べない
      baseMissing = true;
      before.push(...headOk);
    } else {
      before.push(...usableBase);
    }
  }
  return {
    ...EMPTY_LOADED,
    before,
    after,
    changedPaths,
    unreadable,
    baseMissing,
    cdkOutMissing: missing,
    cdkOutStale: stale,
  };
}

/**
 * 選んだブランチの、変更した IaC(Terraform、CloudFormation、CDK の `cdk.out`)の、リソースと、その関係を返す。
 * `terraform`、`cdk synth`、対象のコードは、動かさない。読むパスは、変更ツリーと、`git ls-tree` が返したもの、決まった場所の `*.template.json` だけ。
 * 秘密を含みうるファイル(`.tfstate`、`.tfvars`)と、鍵や認証情報のファイルは、読まない。
 */
export async function loadIacDiagram(
  git: GitPort,
  tree: TreeListPort,
  parser: HclParserPort,
  requestedRef: string | undefined,
  options: Readers & FreshnessOptions & { readonly source?: string | undefined } = {},
): Promise<IacDiagramResult> {
  const requested = options.source;
  if (requested !== undefined && !IAC_SOURCES.includes(requested as IacSource)) {
    return { ok: false, error: "unknown-source" };
  }
  const selected = await selectBranch(git, requestedRef);
  if (!selected.ok) return selected;
  const { base, branch } = selected;
  if (branch === null || base === null) {
    return {
      ok: true,
      value: { branch, base, source: null, sources: [], ...EMPTY, notes: NO_NOTES },
    };
  }

  const changes = await readChanges(git, base, branch);
  const secretFiles = changes.filter((c) => isTerraformSecretPath(c.path)).length;
  const terraform = changes.filter(
    (c) => isTerraformPath(c.path) && !isTerraformSecretPath(c.path) && !isSensitivePath(c.path),
  );
  const [branchFiles, baseFiles] = await Promise.all([
    tree.listBranchFiles(branch),
    tree.listBaseFiles(base, branch),
  ]);
  const scope: Scope = { base, branch, branchFiles, baseFiles };
  const { templateParser, workTree } = options;

  // CDK: 作業中のフォルダーで開かれているブランチなら、作業中のフォルダーの `cdk.out` を先に読む
  const checkedOut = workTree !== undefined && (await git.currentBranch()) === branch;
  const readHead = async (path: string): Promise<string | null> =>
    checkedOut
      ? ((await workTree.readWorkFile(path)) ?? git.readBranchFile(branch, path))
      : git.readBranchFile(branch, path);
  const apps = templateParser === undefined ? [] : await findCdkApps(scope, changes, readHead);
  const outDirs = apps.map((a) => a.out);

  // CloudFormation: 拡張子で絞り、先頭(削除なら基準)の文字に、テンプレートの印があるものだけ
  const allCandidates = changes.filter(
    (c) =>
      isTemplateCandidatePath(c.path) &&
      !isSensitivePath(c.path) &&
      !outDirs.some((out) => c.path.startsWith(`${out}/`)),
  );
  // 読む量を絞る: 300 まで。読まなかった分は、読めないファイルに入れる
  const candidates = allCandidates.slice(0, MAX_FILES);
  const skipped = allCandidates.length - candidates.length;
  const templates =
    templateParser === undefined
      ? []
      : await readCloudFormation(git, templateParser, scope, candidates);

  const present: Record<IacSource, boolean> = {
    terraform: terraform.length > 0,
    cloudformation: templates.length > 0,
    cdk: apps.length > 0,
  };
  const sources = IAC_SOURCES.filter((s) => present[s]);
  const source = (requested as IacSource | undefined) ?? sources[0] ?? null;

  let loaded = EMPTY_LOADED;
  if (source === "terraform" && terraform.length > 0) {
    loaded = await readTerraform(git, parser, scope, terraform);
  } else if (source === "cloudformation" && templates.length > 0) {
    const read = loadedFromTemplates(templates);
    loaded = { ...read, unreadable: read.unreadable + skipped };
  } else if (source === "cdk" && templateParser !== undefined && apps.length > 0) {
    loaded = await readCdk(git, { templateParser, workTree }, scope, apps, checkedOut, {
      options,
      changes,
    });
  }

  const diagram = buildIacDiagram(loaded.before, loaded.after, loaded.changedPaths);
  return {
    ok: true,
    value: {
      branch,
      base,
      source,
      sources,
      resources: diagram.resources,
      edges: diagram.edges,
      summary: diagram.summary,
      notes: {
        unreadableFiles: loaded.unreadable,
        // 秘密を含みうるファイルは、Terraform のものだけを数える
        secretFiles: source === "terraform" || source === null ? secretFiles : 0,
        truncated: diagram.truncated,
        unresolvedResources: diagram.unresolvedResources,
        dataSources: loaded.dataSources,
        baseMissing: loaded.baseMissing,
        cdkOutMissing: loaded.cdkOutMissing,
        cdkOutStale: loaded.cdkOutStale,
      },
    },
  };
}
