/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- テストで、JSON の応答を、ゆるく読むため */
// MCP サーバー(startMcp)を、同じプロセスの中で動かす、テスト用のクライアント。
import { startMcp, type McpOptions } from "../../src/mcp/main";

export interface TestClient {
  /** 要求を送って、結果(result)か、エラー(error)を返す。 */
  request(method: string, params?: unknown): Promise<{ result?: any; error?: any }>;
  notify(method: string, params?: unknown): void;
  /** 標準入力の文字の塊を、そのまま渡す。 */
  raw(chunk: string): void;
  /** サーバーが書いた、すべてのメッセージ。 */
  readonly out: Record<string, any>[];
}

export function mcpClient(
  options: Partial<McpOptions> & Pick<McpOptions, "env" | "cwd">,
  /** サーバーからの要求(`roots/list` など)への答え。 */
  answer: (method: string) => unknown = () => null,
): TestClient {
  const out: Record<string, any>[] = [];
  const waiting = new Map<number, (message: Record<string, any>) => void>();
  const send = (message: object): void => {
    runtime.feed(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  };
  const runtime = startMcp({
    html: "<html>test</html>",
    version: "0.0.0-test",
    write: (line) => {
      const message = JSON.parse(line) as Record<string, any>;
      out.push(message);
      if (typeof message["method"] === "string" && message["id"] !== undefined) {
        send({ id: message["id"], result: answer(message["method"]) });
      } else if (typeof message["id"] === "number") {
        waiting.get(message["id"])?.(message);
      }
    },
    ...options,
  });
  let id = 0;
  return {
    out,
    raw: (chunk) => {
      runtime.feed(chunk);
    },
    notify: (method, params) => {
      send({ method, params });
    },
    request: (method, params) =>
      new Promise((resolve) => {
        const mine = ++id;
        waiting.set(mine, resolve);
        send({ id: mine, method, params });
      }),
  };
}

export const structured = (reply: { result?: any }): any => reply.result.structuredContent;
