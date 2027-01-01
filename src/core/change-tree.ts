// git の出力を、変更ツリーにそろえる。ここには、git の起動も、ファイルの読み書きもない。
export type ChangeStatus = "added" | "modified" | "deleted";

export interface RawChange {
  readonly path: string;
  readonly status: ChangeStatus;
  /** 文字でないファイルは null。 */
  readonly additions: number | null;
  readonly deletions: number | null;
}

export interface LineCounts {
  readonly additions: number;
  readonly deletions: number;
}

export interface FileNode {
  readonly kind: "file";
  readonly name: string;
  readonly path: string;
  readonly status: ChangeStatus;
  readonly lines: LineCounts | null;
  readonly reason: "binary" | "sensitive" | null;
}

export interface DirNode {
  readonly kind: "dir";
  readonly name: string;
  readonly path: string;
  readonly lines: LineCounts;
  readonly children: readonly TreeNode[];
}

export type TreeNode = FileNode | DirNode;

export interface ChangeTree {
  readonly totals: {
    readonly files: number;
    readonly additions: number;
    readonly deletions: number;
  };
  readonly nodes: readonly TreeNode[];
}

function statusOf(code: string): ChangeStatus {
  if (code === "A") return "added";
  if (code === "D") return "deleted";
  return "modified";
}

/** `git diff --name-status -z` の出力を読む。`--no-renames` で取ったもの(種別とパスの組だけ)を受ける。 */
export function parseNameStatus(raw: string): { status: ChangeStatus; path: string }[] {
  const parts = raw.split("\0");
  const out: { status: ChangeStatus; path: string }[] = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    out.push({ status: statusOf(parts[i] ?? ""), path: parts[i + 1] ?? "" });
  }
  return out;
}

/** `git diff --numstat -z` の出力を読む。文字でないファイルは `-` で返るので、null にする。 */
export function parseNumstat(
  raw: string,
): { path: string; additions: number | null; deletions: number | null }[] {
  const out: { path: string; additions: number | null; deletions: number | null }[] = [];
  for (const entry of raw.split("\0")) {
    if (entry === "") continue;
    const first = entry.indexOf("\t");
    const second = entry.indexOf("\t", first + 1);
    const count = (s: string): number | null => (/^\d+$/.test(s) ? Number(s) : null);
    out.push({
      path: entry.slice(second + 1),
      additions: count(entry.slice(0, first)),
      deletions: count(entry.slice(first + 1, second)),
    });
  }
  return out;
}

export function mergeChanges(
  statuses: readonly { status: ChangeStatus; path: string }[],
  counts: readonly { path: string; additions: number | null; deletions: number | null }[],
): RawChange[] {
  const byPath = new Map(counts.map((c) => [c.path, c]));
  return statuses.map((s) => {
    const c = byPath.get(s.path);
    return {
      path: s.path,
      status: s.status,
      additions: c?.additions ?? null,
      deletions: c?.deletions ?? null,
    };
  });
}

const SENSITIVE_NAMES =
  /^(\.env(\..*)?|\.netrc|\.npmrc|\.pgpass|credentials(\.json)?|.*\.(pem|key|p12|pfx|jks|keystore)|id_(rsa|dsa|ecdsa|ed25519).*)$/;

/** 鍵や認証情報のファイルか。末尾の名前で見分ける(constitution II)。 */
export function isSensitivePath(path: string): boolean {
  return SENSITIVE_NAMES.test(path.slice(path.lastIndexOf("/") + 1));
}

/** 基準ブランチ: `origin/HEAD` が指す手元のブランチ、なければ `main`、`master`。 */
export function resolveBase(originHead: string | null, branches: readonly string[]): string | null {
  const candidates = originHead === null ? ["main", "master"] : [originHead, "main", "master"];
  return candidates.find((c) => branches.includes(c)) ?? null;
}

interface MutableDir {
  name: string;
  path: string;
  dirs: Map<string, MutableDir>;
  files: FileNode[];
}

function fileNode(change: RawChange): FileNode {
  const name = change.path.slice(change.path.lastIndexOf("/") + 1);
  const base = { kind: "file", name, path: change.path, status: change.status } as const;
  if (isSensitivePath(change.path)) return { ...base, lines: null, reason: "sensitive" };
  if (change.additions === null || change.deletions === null)
    return { ...base, lines: null, reason: "binary" };
  return {
    ...base,
    lines: { additions: change.additions, deletions: change.deletions },
    reason: null,
  };
}

const byName = (a: { name: string }, b: { name: string }): number =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : 0;

function freeze(dir: MutableDir): DirNode {
  const dirs = [...dir.dirs.values()].sort(byName).map(freeze);
  const files = [...dir.files].sort(byName);
  const children = [...dirs, ...files];
  const lines = children.reduce<LineCounts>(
    (sum, c) => ({
      additions: sum.additions + (c.lines?.additions ?? 0),
      deletions: sum.deletions + (c.lines?.deletions ?? 0),
    }),
    { additions: 0, deletions: 0 },
  );
  return { kind: "dir", name: dir.name, path: dir.path, lines, children };
}

export function buildChangeTree(changes: readonly RawChange[]): ChangeTree {
  const root: MutableDir = { name: "", path: "", dirs: new Map(), files: [] };
  for (const change of changes) {
    const segments = change.path.split("/");
    let dir = root;
    for (const segment of segments.slice(0, -1)) {
      let next = dir.dirs.get(segment);
      if (next === undefined) {
        next = {
          name: segment,
          path: dir.path === "" ? segment : `${dir.path}/${segment}`,
          dirs: new Map(),
          files: [],
        };
        dir.dirs.set(segment, next);
      }
      dir = next;
    }
    dir.files.push(fileNode(change));
  }
  const top = freeze(root);
  return {
    totals: {
      files: changes.length,
      additions: top.lines.additions,
      deletions: top.lines.deletions,
    },
    nodes: top.children,
  };
}
