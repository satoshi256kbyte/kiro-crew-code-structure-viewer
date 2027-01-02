// Kiro Crew(MCP Apps のホスト)との、postMessage の JSON-RPC。`ui/initialize` で始め、API の呼び出しを、ホストの `tools/call` に変える。
// 枠は `null` のオリジンで、ホストの `window.parent` とだけ話す。ネットワークは使わない。
export interface ToolResultParams {
  readonly isError?: boolean;
  readonly structuredContent?: unknown;
}

export interface HostBridge {
  /** ホストに、ツールを呼んでもらう。返らないとき(エラー、返事が読めない)は null。 */
  callTool(name: string, args: Record<string, unknown>): Promise<ToolResultParams | null>;
  /** ホストが、開いたツールの結果を知らせたとき。 */
  onToolResult(handler: (params: ToolResultParams) => void): void;
  /** 握手を始める。 */
  start(): Promise<void>;
}

export interface BridgeEnv {
  /** ホストの窓。 */
  readonly host: { postMessage(message: unknown, targetOrigin: string): void };
  readonly listen: (handler: (event: { source: unknown; data: unknown }) => void) => void;
  /** 自分の窓(`source` の比べ用)。 */
  readonly self: unknown;
  readonly hostWindow: unknown;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function createHostBridge(env: BridgeEnv): HostBridge {
  let nextId = 1;
  const pending = new Map<number, (reply: { result?: unknown; error?: unknown }) => void>();
  let toolResult: ((params: ToolResultParams) => void) | null = null;

  env.listen((event) => {
    // 親の窓からのものだけを受ける
    if (event.source !== env.hostWindow || !isObject(event.data)) return;
    const { id, method, params } = event.data;
    if (typeof id === "number" && method === undefined) {
      const done = pending.get(id);
      pending.delete(id);
      done?.(event.data);
    } else if (method === "ui/notifications/tool-result" && isObject(params)) {
      toolResult?.(params);
    }
  });

  const post = (message: object): void => {
    env.host.postMessage({ jsonrpc: "2.0", ...message }, "*");
  };
  const request = (
    method: string,
    params: object,
  ): Promise<{ result?: unknown; error?: unknown }> =>
    new Promise((resolve) => {
      const id = nextId++;
      pending.set(id, resolve);
      post({ id, method, params });
    });

  return {
    async callTool(name, args) {
      const reply = await request("tools/call", { name, arguments: args });
      return reply.error === undefined && isObject(reply.result) ? reply.result : null;
    },
    onToolResult(handler) {
      toolResult = handler;
    },
    async start() {
      await request("ui/initialize", {
        protocolVersion: "2026-01-26",
        appInfo: { name: "Sabun-miru", version: "1" },
        appCapabilities: {},
      });
      post({ method: "ui/notifications/initialized", params: {} });
    },
  };
}

/** API の呼び出し(`fetch` の形)を、`sabun_miru_api` の呼び出しに変える。 */
export function apiThroughHost(
  bridge: Pick<HostBridge, "callTool">,
  repo: () => string | null,
): (url: string, init?: RequestInit) => Promise<Response> {
  const fail = (): Response => new Response('{"error":"host-failed"}', { status: 502 });
  return async (url, init) => {
    const target = repo();
    if (target === null) return fail();
    const parsed = new URL(url, "http://sabun-miru.invalid");
    const args: Record<string, unknown> = {
      repo: target,
      method: init?.method ?? "GET",
      path: parsed.pathname,
      query: Object.fromEntries(parsed.searchParams),
    };
    if (typeof init?.body === "string") args["body"] = JSON.parse(init.body) as unknown;
    const result = await bridge.callTool("sabun_miru_api", args);
    const content = result?.structuredContent;
    if (result === null || result.isError === true || !isObject(content)) return fail();
    const { status, body } = content;
    if (typeof status !== "number" || typeof body !== "string") return fail();
    return new Response(body, { status, headers: { "content-type": "application/json" } });
  };
}
