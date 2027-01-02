// App のバックエンドの要求の扱い。ゲートウェイの逆プロキシ(`/apps/<名前>/api/*`)から来る要求を、署名を確かめてから、
// 既存の API(`createApp`)に渡す。開くフォルダーは、要求ごとに `repo` で受け、許す範囲と作業ツリーの決まりで確かめ直す。
import { PROBLEM_TEXT } from "../core/problem-text";
import { shortSha } from "../core/repo-layout";
import { API_PATHS } from "../mcp/tools";
import type { Workspace } from "../mcp/workspace";
import type { ProxyRequest } from "./proxy-auth";

export interface HandlerRequest {
  readonly method: string;
  readonly target: string;
  readonly body: Buffer;
  readonly headers: Readonly<Record<string, string | undefined>>;
}

export interface HandlerResponse {
  readonly status: number;
  readonly body: string;
}

export const HEALTH_PATH = "/health";
const MAX_REQUEST_BODY = 64 * 1024;

const json = (status: number, value: unknown): HandlerResponse => ({
  status,
  body: JSON.stringify(value),
});

export interface HandlerDeps {
  readonly verify: (request: ProxyRequest) => boolean;
  readonly workspace: () => Promise<Workspace>;
  /** 開いたフォルダーの基準ブランチ(`origin/HEAD`、`main`、`master` の順)。 */
  readonly baseOf: (root: string) => Promise<string | null>;
}

export function createHandler(
  deps: HandlerDeps,
): (req: HandlerRequest) => Promise<HandlerResponse> {
  return async (req) => {
    const url = new URL(req.target, "http://sabun-miru.invalid");
    // 生きているかの確かめは、署名なしで答える(App Kit の決まり)。中身は返さない
    if (url.pathname === HEALTH_PATH && req.method === "GET") return json(200, { status: "ok" });
    const signed = deps.verify({
      method: req.method,
      target: req.target,
      body: req.body,
      signature: req.headers["x-kirocrew-proxy-v2"],
      nonce: req.headers["x-kirocrew-proxy-nonce"],
    });
    if (!signed) return json(401, { error: "unauthorized" });
    if (req.method !== "GET" && req.method !== "POST") return json(405, { error: "method" });
    if (req.body.length > MAX_REQUEST_BODY) return json(413, { error: "too-large" });
    const workspace = await deps.workspace();

    if (url.pathname === "/api/repos" && req.method === "GET") {
      return json(200, { repos: await workspace.repos() });
    }
    const repo = url.searchParams.get("repo");
    if (repo === null || repo.length > 4096) return json(400, { error: "no-repo" });
    const opened = await workspace.open(repo);
    if (url.pathname === "/api/resolve" && req.method === "GET") {
      if (!opened.ok)
        return json(200, { error: opened.error, message: PROBLEM_TEXT[opened.error] });
      const { root, name, kind, head } = opened.value;
      return json(200, {
        repo: root,
        name,
        folder: root.split("/").pop() ?? "",
        kind,
        ref: head.ref,
        detached: head.ref === null && head.sha !== null ? shortSha(head.sha) : null,
        base: await deps.baseOf(root),
      });
    }
    if (!API_PATHS.includes(url.pathname)) return json(404, { error: "not-found" });
    if (!opened.ok) return json(503, { error: opened.error });
    // 受けた名前で、オブジェクトの property を書かない(__proto__ など)。名前と値の組から、作り直す
    const query = Object.fromEntries(
      [...url.searchParams].filter(([key]) => key !== "repo" && key !== "__proto__"),
    );
    let body: unknown;
    if (req.method === "POST") {
      try {
        body = JSON.parse(req.body.toString("utf8"));
      } catch {
        return json(400, { error: "invalid-settings" });
      }
    }
    const method = req.method === "POST" ? "POST" : "GET";
    const r = await workspace.api(opened.value, method, url.pathname, query, body);
    return { status: r.status, body: r.body };
  };
}
