// ツール `open_sabun_miru`(画面を開く)と、`sabun_miru_api`(画面からの、API の呼び出し。モデルには見せない)。
import { PROBLEM_TEXT } from "../core/problem-text";
import { shortSha } from "../core/repo-layout";
import { INVALID_PARAMS, RpcError } from "./rpc";
import { notFoundResult, problemResult, type Workspace } from "./workspace";

export const UI_URI = "ui://sabun-miru/app";
export const UI_MIME = "text/html;profile=mcp-app";

/** 画面が呼んでよい API の道(docs/API.md)。 */
export const API_PATHS: readonly string[] = [
  "/api/change-tree",
  "/api/file-diff",
  "/api/class-diagram",
  "/api/iac-diagram",
  "/api/metrics",
  "/api/keywords",
  "/api/worktrees",
];

const MAX_PATH = 4096;
const MAX_REF = 200;
const MAX_QUERY_ENTRIES = 10;
const MAX_QUERY_VALUE = 4096;
const MAX_BODY_CHARS = 64 * 1024;

export const TOOLS = [
  {
    name: "open_sabun_miru",
    title: "Sabun-miru を開く",
    description:
      "Git リポジトリ(作業ツリーでもよい)の、基準ブランチとの差を、変更ツリー、差分、クラス図、指標で見る画面(Sabun-miru)を開く。" +
      "見るだけで、リポジトリは書き換えない。repoPath を省略すると、そのチャットの作業フォルダーを開く。",
    inputSchema: {
      type: "object",
      properties: {
        repoPath: {
          type: "string",
          description:
            "開くフォルダーの絶対パス。リポジトリの中のフォルダーや、作業ツリーでもよい。省略すると、作業フォルダー。",
        },
        ref: {
          type: "string",
          description: "最初に見るブランチ。省略すると、そのフォルダーで編集中のブランチ。",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    _meta: { ui: { resourceUri: UI_URI, visibility: ["model", "app"] } },
  },
  {
    name: "sabun_miru_api",
    title: "Sabun-miru の画面の API",
    description: "Sabun-miru の画面が、データを読むために呼ぶ(モデルは呼ばない)。読むだけ。",
    inputSchema: {
      type: "object",
      properties: {
        repo: { type: "string", description: "開いたフォルダーの絶対パス" },
        method: { type: "string", enum: ["GET", "POST"] },
        path: { type: "string", enum: API_PATHS },
        query: { type: "object", additionalProperties: { type: "string" } },
        body: {},
      },
      required: ["repo", "method", "path"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    _meta: { ui: { visibility: ["app"] } },
  },
] as const;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const hasControl = (text: string): boolean => {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
};

function args(params: unknown): Record<string, unknown> {
  if (!isObject(params) || typeof params["name"] !== "string") {
    throw new RpcError(INVALID_PARAMS, "invalid params");
  }
  const given = params["arguments"];
  if (given === undefined) return {};
  if (!isObject(given)) throw new RpcError(INVALID_PARAMS, "invalid arguments");
  return given;
}

/** 入力の確かめ。外れたら、内容を書かずに、INVALID_PARAMS。 */
function text(value: unknown, max: number, control: boolean): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length > max || (control && hasControl(value))) {
    throw new RpcError(INVALID_PARAMS, "invalid arguments");
  }
  return value;
}

export interface ToolResult {
  readonly content: readonly { type: "text"; text: string }[];
  readonly structuredContent: Record<string, unknown>;
  readonly isError?: true;
  readonly _meta?: Record<string, unknown>;
}

async function openSabunMiru(
  workspace: Workspace,
  given: Record<string, unknown>,
): Promise<ToolResult> {
  const repoPath = text(given["repoPath"], MAX_PATH, true);
  const ref = text(given["ref"], MAX_REF, true);
  if (ref === "") throw new RpcError(INVALID_PARAMS, "invalid arguments");
  const opened = await workspace.open(repoPath ?? (await workspace.defaultTarget()));
  const meta = { ui: { resourceUri: UI_URI } };
  if (!opened.ok) {
    return {
      isError: true,
      content: [{ type: "text", text: PROBLEM_TEXT[opened.error] }],
      structuredContent: { error: opened.error },
      _meta: meta,
    };
  }
  const { root, name, kind, head } = opened.value;
  const detached = head.ref === null && head.sha !== null ? shortSha(head.sha) : null;
  const shown = ref ?? head.ref;
  const where = kind === "linked" ? `${name}(作業ツリー ${root.split("/").pop() ?? ""})` : name;
  const state =
    ref !== undefined
      ? `ブランチ ${ref}`
      : head.ref !== null
        ? `ブランチ ${head.ref}`
        : `ブランチではなく、コミット ${detached ?? "不明"} を見ています`;
  return {
    content: [{ type: "text", text: `Sabun-miru を開きました: ${where}、${state}` }],
    structuredContent: { repo: root, name, kind, ref: shown, detached },
    _meta: meta,
  };
}

function query(value: unknown): Record<string, string> {
  if (value === undefined) return {};
  if (!isObject(value)) throw new RpcError(INVALID_PARAMS, "invalid arguments");
  const entries = Object.entries(value);
  if (entries.length > MAX_QUERY_ENTRIES) throw new RpcError(INVALID_PARAMS, "invalid arguments");
  const out: [string, string][] = [];
  for (const [key, entry] of entries) {
    if (typeof entry !== "string" || entry.length > MAX_QUERY_VALUE || hasControl(key)) {
      throw new RpcError(INVALID_PARAMS, "invalid arguments");
    }
    out.push([key, entry]);
  }
  // 受けた名前で、property を書かない(__proto__ など)
  return Object.fromEntries(out.filter(([key]) => key !== "__proto__"));
}

async function sabunMiruApi(
  workspace: Workspace,
  given: Record<string, unknown>,
): Promise<ToolResult> {
  const repo = text(given["repo"], MAX_PATH, true);
  const method = given["method"];
  const path = given["path"];
  if (repo === undefined || (method !== "GET" && method !== "POST") || typeof path !== "string") {
    throw new RpcError(INVALID_PARAMS, "invalid arguments");
  }
  const search = query(given["query"]);
  const body: unknown = given["body"];
  if (body !== undefined && JSON.stringify(body).length > MAX_BODY_CHARS) {
    throw new RpcError(INVALID_PARAMS, "invalid arguments");
  }
  const done = (status: number, payload: string): ToolResult => ({
    content: [{ type: "text", text: `HTTP ${String(status)}` }],
    structuredContent: { status, body: payload },
  });
  if (!API_PATHS.includes(path)) {
    const r = notFoundResult();
    return done(r.status, r.body);
  }
  const opened = await workspace.open(repo);
  if (!opened.ok) {
    const r = problemResult(opened.error);
    return done(r.status, r.body);
  }
  const r = await workspace.api(opened.value, method, path, search, body);
  return done(r.status, r.body);
}

/** `tools/call` を処理する。 */
export async function callTool(workspace: Workspace, params: unknown): Promise<ToolResult> {
  const given = args(params);
  const name = (params as { name: string }).name;
  if (name === "open_sabun_miru") return openSabunMiru(workspace, given);
  if (name === "sabun_miru_api") return sabunMiruApi(workspace, given);
  throw new RpcError(INVALID_PARAMS, "unknown tool");
}
