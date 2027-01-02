import { describe, expect, it } from "vitest";
import { apiThroughHost, createHostBridge, type BridgeEnv } from "../../src/web/host-bridge";

function setup() {
  const sent: Record<string, unknown>[] = [];
  const host = {};
  const other = {};
  let deliver: (event: { source: unknown; data: unknown }) => void = () => undefined;
  const env: BridgeEnv = {
    host: {
      postMessage: (message) => {
        sent.push(message as Record<string, unknown>);
      },
    },
    hostWindow: host,
    self: {},
    listen: (handler) => {
      deliver = handler;
    },
  };
  const bridge = createHostBridge(env);
  const reply = (data: unknown, source: unknown = host): void => {
    deliver({ source, data });
  };
  return { bridge, sent, reply, other };
}

describe("createHostBridge", () => {
  it("ui/initialize のあとに、initialized を知らせる", async () => {
    const { bridge, sent, reply } = setup();
    const started = bridge.start();
    expect(sent[0]).toMatchObject({
      jsonrpc: "2.0",
      id: 1,
      method: "ui/initialize",
      params: {
        protocolVersion: "2026-01-26",
        appInfo: { name: "Sabun-miru" },
        appCapabilities: {},
      },
    });
    reply({ jsonrpc: "2.0", id: 1, result: { hostContext: {} } });
    await started;
    expect(sent[1]).toEqual({
      jsonrpc: "2.0",
      method: "ui/notifications/initialized",
      params: {},
    });
  });

  it("tools/call の結果を返す。エラーは null", async () => {
    const { bridge, sent, reply } = setup();
    const ok = bridge.callTool("t", { a: 1 });
    expect(sent[0]).toMatchObject({
      method: "tools/call",
      params: { name: "t", arguments: { a: 1 } },
    });
    reply({ jsonrpc: "2.0", id: 1, result: { structuredContent: { x: 1 } } });
    expect(await ok).toEqual({ structuredContent: { x: 1 } });
    const failed = bridge.callTool("t", {});
    reply({ jsonrpc: "2.0", id: 2, error: { code: -1, message: "x" } });
    expect(await failed).toBeNull();
    const odd = bridge.callTool("t", {});
    reply({ jsonrpc: "2.0", id: 3, result: "text" });
    expect(await odd).toBeNull();
  });

  it("親の窓からでないもの、形の違うものは、無視する", () => {
    const { bridge, reply, other } = setup();
    const results: unknown[] = [];
    bridge.onToolResult((p) => results.push(p));
    reply({ method: "ui/notifications/tool-result", params: { x: 1 } }, other);
    reply("text");
    reply(null);
    reply([1]);
    reply({ method: "ui/notifications/tool-result", params: "x" });
    reply({ method: "ui/notifications/other", params: {} });
    expect(results).toEqual([]);
    reply({
      method: "ui/notifications/tool-result",
      params: { structuredContent: { repo: "/r" } },
    });
    expect(results).toEqual([{ structuredContent: { repo: "/r" } }]);
    // 知らない id の返事は無視する
    reply({ id: 99, result: {} });
    // 通知の受け手がなくても、投げない
    const fresh = setup();
    fresh.reply({ method: "ui/notifications/tool-result", params: {} });
  });
});

describe("apiThroughHost", () => {
  const fetchWith = (result: unknown, repo: string | null = "/r") => {
    const calls: { name: string; args: Record<string, unknown> }[] = [];
    const fetcher = apiThroughHost(
      {
        callTool: (name, args) => {
          calls.push({ name, args });
          return Promise.resolve(result as never);
        },
      },
      () => repo,
    );
    return { fetcher, calls };
  };

  it("URL を、path と query に分けて、sabun_miru_api を呼ぶ。応答は Response", async () => {
    const { fetcher, calls } = fetchWith({ structuredContent: { status: 200, body: '{"a":1}' } });
    const res = await fetcher("/api/change-tree?ref=feat%2Fx&x=1");
    expect(calls[0]).toEqual({
      name: "sabun_miru_api",
      args: {
        repo: "/r",
        method: "GET",
        path: "/api/change-tree",
        query: { ref: "feat/x", x: "1" },
      },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(await res.json()).toEqual({ a: 1 });
  });

  it("POST の本文を、値にして渡す。API のエラーの状態は、そのまま", async () => {
    const { fetcher, calls } = fetchWith({
      structuredContent: { status: 400, body: '{"error":"x"}' },
    });
    const res = await fetcher("/api/keywords?ref=a", { method: "POST", body: '{"disabled":[]}' });
    expect(calls[0]?.args).toMatchObject({ method: "POST", body: { disabled: [] } });
    expect(res.status).toBe(400);
  });

  it("開いたフォルダーがない、呼べない、エラーの結果、形の違う結果は、502", async () => {
    for (const result of [
      null,
      { isError: true, structuredContent: { status: 200, body: "{}" } },
      {},
      { structuredContent: { status: "200", body: "{}" } },
      { structuredContent: { status: 200, body: 1 } },
    ]) {
      const res = await fetchWith(result).fetcher("/api/x");
      expect(res.status).toBe(502);
    }
    const none = await fetchWith({ structuredContent: { status: 200, body: "{}" } }, null).fetcher(
      "/api/x",
    );
    expect(none.status).toBe(502);
  });
});
