/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- テストで、JSON の応答を、ゆるく読むため */
// Kiro Crew(MCP Apps のホスト)の代わりをする、テスト用の枠。
// 本物の MCP サーバーの束(dist/sabun-miru-mcp.mjs)を、標準入出力で起動し、返ってきた ui:// の HTML を、
// `sandbox="allow-scripts allow-forms"`(`null` のオリジン)の iframe に入れて、postMessage の JSON-RPC(ui/initialize、tools/call)を橋渡しする。
// Kiro Crew の実物ではない(画面が、実際にマウントされることは、ここでは確かめられない。spec.md の Not Verified)。
import { spawn } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { FrameLocator, Page } from "@playwright/test";

// Playwright は、リポジトリの根から動く
const BUNDLE = join(process.cwd(), "dist", "sabun-miru-mcp.mjs");

export interface McpProcess {
  call(method: string, params?: unknown): Promise<{ result?: any; error?: any }>;
  stderr(): string;
  stop(): Promise<void>;
}

/** 束を、標準入出力で起動して、握手まで済ませる。 */
export async function startMcp(env: Record<string, string>, cwd: string): Promise<McpProcess> {
  const child = spawn(process.execPath, [BUNDLE], {
    cwd,
    env: { PATH: process.env["PATH"] ?? "", ...env },
  });
  let err = "";
  child.stderr.on("data", (c: Buffer) => (err += c.toString()));
  const waiting = new Map<number, (m: { result?: any; error?: any }) => void>();
  let buffer = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    buffer += chunk;
    for (let i = buffer.indexOf("\n"); i >= 0; i = buffer.indexOf("\n")) {
      const message = JSON.parse(buffer.slice(0, i)) as { id?: number; result?: any; error?: any };
      buffer = buffer.slice(i + 1);
      if (typeof message.id === "number") waiting.get(message.id)?.(message);
    }
  });
  let id = 0;
  const call: McpProcess["call"] = (method, params) =>
    new Promise((resolve) => {
      const mine = ++id;
      waiting.set(mine, resolve);
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: mine, method, params })}\n`);
    });
  await call("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "e2e-host", version: "0" },
  });
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  return {
    call,
    stderr: () => err,
    stop: () =>
      new Promise((resolve) => {
        child.once("exit", () => {
          resolve();
        });
        child.stdin.end();
      }),
  };
}

const HOST_PAGE = `<!doctype html><meta charset="utf-8">
<iframe id="app" sandbox="allow-scripts allow-forms" style="width:1100px;height:900px;border:0"></iframe>
<script>
const frame = document.getElementById("app");
const reply = (id, result, error) =>
  frame.contentWindow.postMessage(error ? { jsonrpc: "2.0", id, error } : { jsonrpc: "2.0", id, result }, "*");
window.__sizes = 0;
window.addEventListener("message", async (e) => {
  if (e.source !== frame.contentWindow || typeof e.data !== "object" || e.data === null) return;
  const m = e.data;
  if (m.method === "ui/initialize") {
    reply(m.id, {
      protocolVersion: "2026-01-26",
      hostInfo: { name: "e2e-host", version: "0" },
      hostCapabilities: { serverTools: {} },
      hostContext: { theme: "light", displayMode: "inline" },
    });
  } else if (m.method === "ui/notifications/initialized") {
    frame.contentWindow.postMessage({ jsonrpc: "2.0", method: "ui/notifications/tool-input", params: { arguments: window.__ARGS__ } }, "*");
    frame.contentWindow.postMessage({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: window.__RESULT__ }, "*");
  } else if (m.method === "tools/call") {
    const r = await window.__mcp("tools/call", m.params);
    reply(m.id, r.result, r.error);
  } else if (m.method === "ui/notifications/size-changed") {
    window.__sizes += 1;
  }
});
</script>`;

export interface Mounted {
  app: FrameLocator;
  /** ツールの結果(ホストが、画面に渡したもの)。 */
  result: any;
  /** 枠から出た、http(s) の要求。あってはならない。 */
  external: string[];
  /** 画面が、ホストに知らせた、大きさの変化の数。 */
  sizes(): Promise<number>;
}

/** `open_sabun_miru` を呼び、返った HTML を、枠に入れて、画面が始まるまで進める。 */
export async function mount(
  page: Page,
  mcp: McpProcess,
  args: Record<string, unknown>,
): Promise<Mounted> {
  const external: string[] = [];
  page.on("request", (request) => {
    if (/^https?:/.test(request.url())) external.push(request.url());
  });
  const tools = (await mcp.call("tools/list")).result.tools as { name: string; _meta?: any }[];
  const uri = tools.find((t) => t.name === "open_sabun_miru")?._meta?.ui?.resourceUri as string;
  const html = (await mcp.call("resources/read", { uri })).result.contents[0].text as string;
  const result = (await mcp.call("tools/call", { name: "open_sabun_miru", arguments: args }))
    .result;
  await page.exposeFunction("__mcp", (method: string, params: unknown) => mcp.call(method, params));
  await page.setContent(HOST_PAGE);
  await page.evaluate(
    ([doc, res, given]) => {
      const w = window as any;
      w.__RESULT__ = res;
      w.__ARGS__ = given;
      (document.getElementById("app") as HTMLIFrameElement).srcdoc = doc;
    },
    [html, result, args] as const,
  );
  return {
    app: page.frameLocator("#app"),
    result,
    external,
    sizes: () => page.evaluate(() => (window as any).__sizes as number),
  };
}

/** フォルダーの中の、すべてのファイルの、名前、大きさ、更新の時刻。 */
export function snapshot(root: string): string[] {
  return readdirSync(root, { recursive: true, encoding: "utf8" }).map((name) => {
    const info = statSync(join(root, name));
    return `${name}:${String(info.size)}:${String(info.mtimeMs)}`;
  });
}
