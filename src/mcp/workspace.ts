// 開いてよい場所と、開いた場所ごとの API(`createApp`)を持つ。読むだけ(constitution I)。
import { fileURLToPath } from "node:url";
import type { RepoLayoutPort } from "../core/ports";
import type { Problem } from "../core/repo-layout";
import {
  findRepoRoot,
  realRoots,
  resolveRepo,
  type RepoLocation,
  type ResolveResult,
} from "../core/repo-resolver";
import {
  buildWorktrees,
  checkedOutAt,
  discoverGroups,
  listWorktrees,
  problemWorktrees,
  type WorktreeGroup,
} from "../core/worktrees";

/** `createApp` が返す、API の入口のうち、使う部分。 */
export interface ApiApp {
  request(input: string, init?: RequestInit): Response | Promise<Response>;
}

export interface WorkspaceDeps {
  readonly layout: RepoLayoutPort;
  /** 開いた場所ごとの API。同じ場所には、同じものを使う。 */
  readonly createApi: (location: RepoLocation) => ApiApp;
  /** 環境変数 `SABUN_MIRU_ALLOWED_ROOTS` の、絶対パスの一覧。 */
  readonly configuredRoots: readonly string[];
  /** 環境変数 `SABUN_MIRU_DEFAULT_REPO`。なければ null。 */
  readonly defaultRepo: string | null;
  /** このサーバーを起動したフォルダー。 */
  readonly startDir: string;
  /** クライアントが伝えた作業フォルダー(`roots/list`)。伝えなければ空。 */
  readonly clientRoots: () => Promise<string[]>;
}

/** 環境変数の値(`:` 区切り)から、絶対パスだけを取る。 */
export function parseRoots(value: string | undefined): string[] {
  return (value ?? "").split(":").filter((entry) => entry.startsWith("/") && !entry.includes("\0"));
}

/** `file://` の URI を、絶対パスにする。ほかの形は null。 */
export function fileUriToPath(uri: unknown): string | null {
  if (typeof uri !== "string" || !uri.startsWith("file://")) return null;
  try {
    return fileURLToPath(uri);
  } catch {
    return null;
  }
}

export interface ApiResult {
  readonly status: number;
  readonly body: string;
}

export interface Workspace {
  /** 既定で開くフォルダー(クライアントの作業フォルダー、環境変数、起動したフォルダーの順)。 */
  defaultTarget(): Promise<string>;
  open(target: string): Promise<ResolveResult>;
  /** 許す範囲の中の、リポジトリの一覧(元のリポジトリごと)。開く対象が決まっていないときに、選ばせる。 */
  repos(): Promise<WorktreeGroup[]>;
  api(
    location: RepoLocation,
    method: "GET" | "POST",
    path: string,
    query: Readonly<Record<string, string>>,
    body: unknown,
  ): Promise<ApiResult>;
}

const error = (status: number, code: string): ApiResult => ({
  status,
  body: JSON.stringify({ error: code }),
});

/** 応答の本文の上限(文字数)。 */
export const MAX_BODY = 5 * 1024 * 1024;

export function createWorkspace(deps: WorkspaceDeps): Workspace {
  const apis = new Map<string, ApiApp>();
  const apiFor = (location: RepoLocation): ApiApp => {
    let api = apis.get(location.root);
    if (api === undefined) {
      api = deps.createApi(location);
      apis.set(location.root, api);
    }
    return api;
  };

  /** 開いてよい場所: 環境変数、クライアントの作業フォルダー、既定のフォルダー。それぞれのリポジトリの根も含む。 */
  async function allowedRoots(): Promise<string[]> {
    const trusted = [
      ...deps.configuredRoots,
      ...(await deps.clientRoots()),
      ...(deps.defaultRepo === null ? [deps.startDir] : [deps.defaultRepo]),
    ];
    const roots = await Promise.all(
      trusted.map(async (path) => [path, await findRepoRoot(deps.layout, path)] as const),
    );
    return realRoots(
      deps.layout,
      roots.flatMap(([path, root]) => (root === null ? [path] : [path, root])),
    );
  }

  return {
    async defaultTarget() {
      const [first] = await deps.clientRoots();
      return first ?? deps.defaultRepo ?? deps.startDir;
    },
    async open(target) {
      return resolveRepo(deps.layout, target, await allowedRoots());
    },
    async repos() {
      return discoverGroups(deps.layout, await allowedRoots(), "");
    },
    async api(location, method, path, query, body) {
      const allowed = await allowedRoots();
      if (path === "/api/worktrees") {
        const found = await resolveRepo(deps.layout, location.root, allowed);
        const listing = found.ok
          ? await buildWorktrees(deps.layout, found.value, allowed)
          : problemWorktrees(found.error);
        return { status: 200, body: JSON.stringify(listing) };
      }
      let target = location;
      const ref = query["ref"];
      if (ref !== undefined) {
        // 選んだブランチが、別の作業ツリーで開かれているなら、その作業ツリーで答える(指標は、そこの作業中のレポートを読む)
        const group = await listWorktrees(deps.layout, location.commonDir, allowed);
        const where = checkedOutAt(group, ref, location.root);
        if (where !== null && where !== location.root) {
          const other = await resolveRepo(deps.layout, where, allowed);
          if (other.ok && other.value.commonDir === location.commonDir) target = other.value;
        }
      }
      const search = new URLSearchParams(query).toString();
      const init: RequestInit =
        method === "POST"
          ? {
              method,
              headers: { "content-type": "application/json" },
              body: JSON.stringify(body ?? null),
            }
          : { method };
      const res = await apiFor(target).request(search === "" ? path : `${path}?${search}`, init);
      const text = await res.text();
      return text.length > MAX_BODY ? error(413, "too-large") : { status: res.status, body: text };
    },
  };
}

/** 開けない理由を、`sabun_miru_api` の結果にする。 */
export const problemResult = (problem: Problem): ApiResult => error(503, problem);
export const notFoundResult = (): ApiResult => error(404, "not-found");
