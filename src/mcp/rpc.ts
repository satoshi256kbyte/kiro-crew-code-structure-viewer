// JSON-RPC 2.0 を、1 行 1 メッセージで読み書きする(MCP の stdio)。標準出力には、メッセージだけを書く。
export class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
    this.name = "RpcError";
  }
}

export const PARSE_ERROR = -32700;
export const INVALID_REQUEST = -32600;
export const METHOD_NOT_FOUND = -32601;
export const INVALID_PARAMS = -32602;
export const INTERNAL_ERROR = -32603;
export const RESOURCE_NOT_FOUND = -32002;

/** 1 行の上限(文字数)。超えた行は、読まずに捨てて、エラーを返す。 */
export const MAX_LINE = 1024 * 1024;

export interface RpcHandler {
  request(method: string, params: unknown): Promise<unknown>;
  notification(method: string, params: unknown): void;
}

export interface Rpc {
  /** 1 行を処理する(テスト用にも使う)。 */
  receive(line: string): Promise<void>;
  /** クライアントへの要求。`ms` で返らなければ、null。 */
  call(method: string, params: unknown, ms: number): Promise<unknown>;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string | number =>
  typeof value === "string" || (typeof value === "number" && Number.isFinite(value));

export function createRpc(handler: RpcHandler, write: (line: string) => void): Rpc {
  const pending = new Map<string | number, (result: unknown) => void>();
  let nextId = 1;
  const send = (message: object): void => {
    write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  };
  const fail = (id: string | number | null, code: number, message: string): void => {
    send({ id, error: { code, message } });
  };

  return {
    async receive(line) {
      if (line.length > MAX_LINE) {
        fail(null, INVALID_REQUEST, "message too large");
        return;
      }
      if (line.trim() === "") return;
      let message: unknown;
      try {
        message = JSON.parse(line);
      } catch {
        fail(null, PARSE_ERROR, "parse error");
        return;
      }
      if (!isObject(message) || message["jsonrpc"] !== "2.0") {
        fail(null, INVALID_REQUEST, "invalid request");
        return;
      }
      const { id, method, params } = message;
      if (typeof method === "string") {
        if (id === undefined) {
          handler.notification(method, params);
          return;
        }
        if (!isId(id)) {
          fail(null, INVALID_REQUEST, "invalid id");
          return;
        }
        try {
          send({ id, result: await handler.request(method, params) });
        } catch (error) {
          // 理由の文に、パスや中身が入りうるので、決めた文だけを返す(constitution II)
          if (error instanceof RpcError) fail(id, error.code, error.message);
          else fail(id, INTERNAL_ERROR, "internal error");
        }
        return;
      }
      // クライアントからの、こちらの要求への返事
      if (isId(id)) {
        const done = pending.get(id);
        pending.delete(id);
        done?.("error" in message ? null : message["result"]);
        return;
      }
      fail(null, INVALID_REQUEST, "invalid request");
    },
    call(method, params, ms) {
      const id = `s${String(nextId++)}`;
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          resolve(null);
        }, ms);
        pending.set(id, (result) => {
          clearTimeout(timer);
          resolve(result);
        });
        send({ id, method, params });
      });
    },
  };
}

/** 標準入力の文字の塊から、1 行ずつ取り出す。`MAX_LINE` を超える行は、改行まで捨て、超えたことを 1 度だけ知らせる。 */
export function createLineSplitter(onLine: (line: string) => void): (chunk: string) => void {
  let buffer = "";
  let dropping = false;
  return (chunk) => {
    buffer += chunk;
    for (;;) {
      const newline = buffer.indexOf("\n");
      if (newline < 0) break;
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      if (dropping) dropping = false;
      else onLine(line);
    }
    if (buffer.length > MAX_LINE) {
      if (!dropping) onLine(buffer);
      dropping = true;
      buffer = "";
    }
  };
}
