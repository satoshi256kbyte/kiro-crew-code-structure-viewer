// MCP サーバーの組み立て。入出力は、受け取った関数で行う(テストできるように)。
import { basename } from "node:path";
import { createClassParser, type ParserAssets } from "../adapters/class-parser";
import { createGitPort } from "../adapters/git";
import { createHclParser } from "../adapters/hcl-parser";
import { createTemplateParser } from "../adapters/template-parser";
import { createRepoLayoutPort } from "../adapters/repo-layout";
import { createWorkTreePort } from "../adapters/work-tree";
import { createApp } from "../server/app";
import { createLineSplitter, createRpc, type RpcHandler } from "./rpc";
import { createServer } from "./server";
import {
  createWorkspace,
  fileUriToPath,
  parseRoots,
  type ApiApp,
  type Workspace,
} from "./workspace";

export interface McpOptions {
  readonly env: Readonly<Record<string, string | undefined>>;
  /** このサーバーを起動したフォルダー。 */
  readonly cwd: string;
  readonly html: string;
  readonly version: string;
  /** 1 つのファイルにまとめた配布で、wasm の中身を渡す。なければ、`node_modules` から読む。 */
  readonly parserAssets?: ParserAssets;
  readonly write: (line: string) => void;
  /** クライアントへの要求の待ち時間(ミリ秒)。 */
  readonly rootsTimeoutMs?: number;
}

export interface McpRuntime {
  /** 標準入力の文字の塊を渡す。 */
  feed(chunk: string): void;
  /** 処理中のメッセージが、すべて終わるまで待つ(テスト用)。 */
  idle(): Promise<void>;
}

/** クライアントが、`roots/list` に答えられるか(initialize の capabilities に `roots` がある)。 */
export function hasRootsCapability(params: unknown): boolean {
  if (typeof params !== "object" || params === null) return false;
  const caps = (params as { capabilities?: unknown }).capabilities;
  return typeof caps === "object" && caps !== null && "roots" in caps;
}

export function startMcp(options: McpOptions): McpRuntime {
  const layout = createRepoLayoutPort();
  const classParser = createClassParser(options.parserAssets);
  const hclParser = createHclParser(options.parserAssets);
  const templateParser = createTemplateParser();
  let rootsSupported = false;
  let rpc: ReturnType<typeof createRpc> | null = null;

  const workspace: Workspace = createWorkspace({
    layout,
    createApi: (location): ApiApp => {
      const git = createGitPort(location.root);
      const workTree = createWorkTreePort(location.root);
      return createApp({
        git,
        tree: git,
        classParser,
        hclParser,
        templateParser,
        workTree,
        fileTimes: workTree,
        commitTimes: git,
        repoName: basename(location.root),
      });
    },
    configuredRoots: parseRoots(options.env["SABUN_MIRU_ALLOWED_ROOTS"]),
    defaultRepo: parseRoots(options.env["SABUN_MIRU_DEFAULT_REPO"])[0] ?? null,
    startDir: options.cwd,
    clientRoots: async () => {
      if (!rootsSupported || rpc === null) return [];
      const reply = await rpc.call("roots/list", {}, options.rootsTimeoutMs ?? 2000);
      const roots = (reply as { roots?: unknown } | null)?.roots;
      if (!Array.isArray(roots)) return [];
      return roots.flatMap((root: unknown) => {
        const path = fileUriToPath((root as { uri?: unknown } | null)?.uri);
        return path === null ? [] : [path];
      });
    },
  });

  const inner = createServer({ workspace, html: options.html, version: options.version });
  const handler: RpcHandler = {
    request(method, params) {
      if (method === "initialize") rootsSupported = hasRootsCapability(params);
      return inner.request(method, params);
    },
    notification: (method, params) => {
      inner.notification(method, params);
    },
  };
  const active = createRpc(handler, options.write);
  rpc = active;
  const running = new Set<Promise<void>>();
  const feed = createLineSplitter((line) => {
    const task = active.receive(line).catch(() => undefined);
    running.add(task);
    void task.finally(() => running.delete(task));
  });
  return {
    feed,
    idle: async () => {
      while (running.size > 0) await Promise.all([...running]);
    },
  };
}
