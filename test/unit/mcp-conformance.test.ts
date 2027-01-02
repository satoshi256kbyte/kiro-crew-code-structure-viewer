// 公式 SDK のクライアントで、サーバーと話す。応答の形が、標準(と、MCP Apps の決まり)に合うことを確かめる(開発用の依存。SC-001)。
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { ListRootsRequestSchema, type JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startMcp } from "../../src/mcp/main";
import { buildWorktreeFixture, type WorktreeFixture } from "../fixtures/worktrees";

let dir: string;
let fx: WorktreeFixture;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "rsv-conf-"));
  fx = buildWorktreeFixture(join(dir, "w"));
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** 同じプロセスの中で、サーバーとつなぐ(標準入出力の行を、そのまま渡す)。 */
function connect(cwd: string): Transport {
  const runtime = startMcp({
    env: { SABUN_MIRU_ALLOWED_ROOTS: fx.root },
    cwd,
    html: "<html>app</html>",
    version: "1.2.3",
    write: (line) => {
      transport.onmessage?.(JSON.parse(line) as JSONRPCMessage);
    },
  });
  const transport: Transport = {
    start: () => Promise.resolve(),
    send: (message) => {
      runtime.feed(`${JSON.stringify(message)}\n`);
      return Promise.resolve();
    },
    close: () => Promise.resolve(),
  };
  return transport;
}

describe("公式 SDK のクライアント", () => {
  it("握手、tools/list、tools/call、resources/list、resources/read が、標準の形で通る", async () => {
    const client = new Client({ name: "conformance", version: "0" });
    await client.connect(connect(dir));
    expect(client.getServerVersion()).toMatchObject({ name: "sabun-miru", version: "1.2.3" });
    expect(client.getServerCapabilities()).toMatchObject({ tools: {}, resources: {} });

    const { tools } = await client.listTools();
    const open = tools.find((t) => t.name === "open_sabun_miru");
    // MCP Apps: ツールの定義に、ui:// の resourceUri
    expect(open?._meta?.["ui"]).toEqual({
      resourceUri: "ui://sabun-miru/app",
      visibility: ["model", "app"],
    });
    expect(tools.find((t) => t.name === "sabun_miru_api")?._meta?.["ui"]).toEqual({
      visibility: ["app"],
    });

    const result = await client.callTool({
      name: "open_sabun_miru",
      arguments: { repoPath: fx.docs },
    });
    expect(result.isError).toBeUndefined();
    expect(result._meta).toEqual({ ui: { resourceUri: "ui://sabun-miru/app" } });
    expect(result.structuredContent).toMatchObject({ kind: "linked", ref: "feature/docs" });
    expect(result.content).toEqual([
      { type: "text", text: expect.stringContaining("Sabun-miru") as string },
    ]);

    const { resources } = await client.listResources();
    expect(resources[0]).toMatchObject({
      uri: "ui://sabun-miru/app",
      mimeType: "text/html;profile=mcp-app",
    });
    const read = await client.readResource({ uri: "ui://sabun-miru/app" });
    expect(read.contents[0]).toMatchObject({
      uri: "ui://sabun-miru/app",
      mimeType: "text/html;profile=mcp-app",
      text: "<html>app</html>",
    });
    expect(read.contents[0]?._meta?.["ui"]).toMatchObject({
      csp: { connectDomains: [], resourceDomains: [], frameDomains: [], baseUriDomains: [] },
    });
    // ツールの結果の ui:// は、resources/read で読める(ホストが、この順で描く)
    const uri = (result._meta as { ui: { resourceUri: string } }).ui.resourceUri;
    expect((await client.readResource({ uri })).contents).toHaveLength(1);
    await client.ping();
    await client.close();
  });

  it("クライアントが roots を持つと、作業フォルダーとして使う", async () => {
    const client = new Client(
      { name: "conformance", version: "0" },
      { capabilities: { roots: {} } },
    );
    client.setRequestHandler(ListRootsRequestSchema, () => ({
      roots: [{ uri: pathToFileURL(fx.metrics).href, name: "session" }],
    }));
    await client.connect(connect(dir));
    const result = await client.callTool({ name: "open_sabun_miru", arguments: {} });
    expect(result.structuredContent).toMatchObject({ ref: "feature/metrics", kind: "linked" });
    await client.close();
  });

  it("失敗の結果も、標準の形(isError と content)", async () => {
    const client = new Client({ name: "conformance", version: "0" });
    await client.connect(connect(dir));
    const result = await client.callTool({
      name: "open_sabun_miru",
      arguments: { repoPath: tmpdir() },
    });
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toEqual({ error: "not-allowed" });
    await expect(
      client.callTool({ name: "open_sabun_miru", arguments: { ref: 1 } }),
    ).rejects.toThrow();
    await client.close();
  });
});
