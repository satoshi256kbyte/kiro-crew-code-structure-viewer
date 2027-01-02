import { describe, expect, it } from "vitest";
import {
  createLineSplitter,
  createRpc,
  INTERNAL_ERROR,
  INVALID_REQUEST,
  MAX_LINE,
  METHOD_NOT_FOUND,
  PARSE_ERROR,
  RpcError,
  type RpcHandler,
} from "../../src/mcp/rpc";

function setup(handler?: Partial<RpcHandler>) {
  const out: Record<string, unknown>[] = [];
  const notes: [string, unknown][] = [];
  const rpc = createRpc(
    {
      request: (method, params) => {
        if (method === "echo") return Promise.resolve(params);
        if (method === "rpc-error") return Promise.reject(new RpcError(-32602, "bad"));
        if (method === "boom") return Promise.reject(new Error("SECRET /home/u/source"));
        return Promise.reject(new RpcError(METHOD_NOT_FOUND, "method not found"));
      },
      notification: (method, params) => {
        notes.push([method, params]);
      },
      ...handler,
    },
    (line) => {
      expect(line.endsWith("\n")).toBe(true);
      out.push(JSON.parse(line) as Record<string, unknown>);
    },
  );
  return { rpc, out, notes };
}

describe("createRpc", () => {
  it("要求に、結果を返す", async () => {
    const { rpc, out } = setup();
    await rpc.receive('{"jsonrpc":"2.0","id":1,"method":"echo","params":{"a":1}}');
    expect(out).toEqual([{ jsonrpc: "2.0", id: 1, result: { a: 1 } }]);
  });
  it("文字の id も、そのまま返す", async () => {
    const { rpc, out } = setup();
    await rpc.receive('{"jsonrpc":"2.0","id":"x","method":"echo","params":1}');
    expect(out[0]).toMatchObject({ id: "x", result: 1 });
  });
  it("RpcError は、コードと文をそのまま返す。そのほかの失敗は、中身を含めず、内部エラー", async () => {
    const { rpc, out } = setup();
    await rpc.receive('{"jsonrpc":"2.0","id":1,"method":"rpc-error"}');
    await rpc.receive('{"jsonrpc":"2.0","id":2,"method":"boom"}');
    expect(out[0]).toMatchObject({ id: 1, error: { code: -32602, message: "bad" } });
    expect(out[1]).toEqual({
      jsonrpc: "2.0",
      id: 2,
      error: { code: INTERNAL_ERROR, message: "internal error" },
    });
  });
  it("通知には、返事をしない", async () => {
    const { rpc, out, notes } = setup();
    await rpc.receive('{"jsonrpc":"2.0","method":"notifications/initialized","params":{"x":1}}');
    expect(out).toEqual([]);
    expect(notes).toEqual([["notifications/initialized", { x: 1 }]]);
  });
  it("読めない行と、形の違うものは、エラー。空行は無視する", async () => {
    const { rpc, out } = setup();
    await rpc.receive("{");
    await rpc.receive("");
    await rpc.receive("   ");
    await rpc.receive("[1]");
    await rpc.receive('{"id":1,"method":"echo"}');
    await rpc.receive('{"jsonrpc":"2.0","id":{"a":1},"method":"echo"}');
    await rpc.receive('{"jsonrpc":"2.0","id":null}');
    await rpc.receive('{"jsonrpc":"2.0","id":1.5e999,"method":"echo"}');
    expect(out.map((m) => (m["error"] as { code: number }).code)).toEqual([
      PARSE_ERROR,
      INVALID_REQUEST,
      INVALID_REQUEST,
      INVALID_REQUEST,
      INVALID_REQUEST,
      INVALID_REQUEST,
    ]);
    expect(out.every((m) => m["id"] === null)).toBe(true);
  });
  it("長すぎる行は、読まずにエラー", async () => {
    const { rpc, out } = setup();
    await rpc.receive("x".repeat(MAX_LINE + 1));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      error: { code: INVALID_REQUEST, message: "message too large" },
    });
  });
  it("クライアントへの要求に、返事が来たら、結果を返す。エラーは null", async () => {
    const { rpc, out } = setup();
    const first = rpc.call("roots/list", {}, 1000);
    expect(out[0]).toMatchObject({ id: "s1", method: "roots/list", params: {} });
    await rpc.receive('{"jsonrpc":"2.0","id":"s1","result":{"roots":[]}}');
    expect(await first).toEqual({ roots: [] });
    const second = rpc.call("roots/list", {}, 1000);
    await rpc.receive('{"jsonrpc":"2.0","id":"s2","error":{"code":-1,"message":"x"}}');
    expect(await second).toBeNull();
  });
  it("返事が来なければ、時間で null", async () => {
    const { rpc } = setup();
    expect(await rpc.call("roots/list", {}, 5)).toBeNull();
    // 遅れて来た返事は、無視する
    await rpc.receive('{"jsonrpc":"2.0","id":"s1","result":1}');
  });
  it("知らない id の返事は、無視する", async () => {
    const { rpc, out } = setup();
    await rpc.receive('{"jsonrpc":"2.0","id":99,"result":1}');
    expect(out).toEqual([]);
  });
});

describe("createLineSplitter", () => {
  const collect = () => {
    const lines: string[] = [];
    return { lines, feed: createLineSplitter((l) => lines.push(l)) };
  };
  it("改行で切り、途中の塊は、つなぐ", () => {
    const { lines, feed } = collect();
    feed('{"a":');
    feed("1}\n{");
    feed('"b":2}\n\n');
    expect(lines).toEqual(['{"a":1}', '{"b":2}', ""]);
  });
  it("上限を超える行は、1 度だけ知らせて、改行まで捨てる", () => {
    const { lines, feed } = collect();
    feed("x".repeat(MAX_LINE + 1));
    feed("y".repeat(MAX_LINE + 1));
    feed("tail\nok\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]?.length).toBe(MAX_LINE + 1);
    expect(lines[1]).toBe("ok");
  });
  it("上限ちょうどの行は、そのまま通す", () => {
    const { lines, feed } = collect();
    feed(`${"x".repeat(MAX_LINE)}\n`);
    expect(lines[0]?.length).toBe(MAX_LINE);
  });
});
