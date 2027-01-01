// MCP のメッセージ(initialize、ping、tools/*、resources/*)。プロトコルの版は、知っているものだけを返す。
import {
  INVALID_PARAMS,
  METHOD_NOT_FOUND,
  RESOURCE_NOT_FOUND,
  RpcError,
  type RpcHandler,
} from "./rpc";
import { callTool, TOOLS, UI_MIME, UI_URI } from "./tools";
import type { Workspace } from "./workspace";

export const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"] as const;
const LATEST = "2025-06-18";

/** 枠の設定: 外への通信も、外の読み込みも、入れ子の iframe も、許さない。 */
const UI_META = {
  ui: {
    csp: { connectDomains: [], resourceDomains: [], frameDomains: [], baseUriDomains: [] },
    prefersBorder: true,
  },
} as const;

export interface ServerDeps {
  readonly workspace: Workspace;
  /** 画面の HTML 1 枚。 */
  readonly html: string;
  readonly version: string;
}

export function createServer(deps: ServerDeps): RpcHandler {
  return {
    async request(method, params) {
      switch (method) {
        case "initialize": {
          const asked =
            typeof params === "object" && params !== null
              ? (params as { protocolVersion?: unknown }).protocolVersion
              : undefined;
          const version = SUPPORTED_VERSIONS.find((v) => v === asked) ?? LATEST;
          return {
            protocolVersion: version,
            capabilities: { tools: {}, resources: {} },
            serverInfo: { name: "sabun-miru", title: "Sabun-miru", version: deps.version },
          };
        }
        case "ping":
          return {};
        case "tools/list":
          return { tools: TOOLS };
        case "tools/call":
          return callTool(deps.workspace, params);
        case "resources/list":
          return {
            resources: [
              {
                uri: UI_URI,
                name: "Sabun-miru",
                description: "Git リポジトリの、基準ブランチとの差を見る画面",
                mimeType: UI_MIME,
                _meta: UI_META,
              },
            ],
          };
        case "resources/read": {
          const uri =
            typeof params === "object" && params !== null
              ? (params as { uri?: unknown }).uri
              : undefined;
          if (typeof uri !== "string") throw new RpcError(INVALID_PARAMS, "invalid params");
          if (uri !== UI_URI) throw new RpcError(RESOURCE_NOT_FOUND, "resource not found");
          return { contents: [{ uri, mimeType: UI_MIME, text: deps.html, _meta: UI_META }] };
        }
        default:
          throw new RpcError(METHOD_NOT_FOUND, "method not found");
      }
    },
    notification() {
      // notifications/initialized などは、何もしない
    },
  };
}
