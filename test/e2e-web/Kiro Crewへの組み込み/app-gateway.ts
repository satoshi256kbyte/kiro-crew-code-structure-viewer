// E2E 用の、ゲートウェイの代わり。App のバックエンド(dist-app の束)を起動し、逆プロキシ(`/apps/sabun-miru/api/*`)で、
// ゲートウェイと同じ署名(v2)を付けて渡す。チャットの記録(`/api/chat/slots/<key>`)は、テストが決めた作業フォルダーを返す。
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { build } from "esbuild";
import { signProxyRequest } from "../../../src/app/proxy-auth.ts";

const APP = join(process.cwd(), "dist-app", "sabun-miru");
const SECRET = randomBytes(16).toString("hex");

export interface FakeGateway {
  readonly origin: string;
  /** チャット(セッション)ごとの、作業フォルダー。 */
  readonly sessions: Map<string, string>;
  /** App のバックエンドへ送った要求の道(確かめ用)。 */
  readonly proxied: string[];
  stop(): Promise<void>;
}

async function freePort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((resolve) => s.listen(0, "127.0.0.1", resolve));
  const port = (s.address() as AddressInfo).port;
  await new Promise((resolve) => s.close(resolve));
  return port;
}

export async function startFakeGateway(
  dataHome: string,
  allowedRoots: string[],
): Promise<FakeGateway> {
  const data = join(dataHome, "apps", "sabun-miru", "data");
  mkdirSync(data, { recursive: true });
  writeFileSync(join(data, "settings.json"), JSON.stringify({ allowedRoots }));
  const port = await freePort();
  const backend = spawn(process.execPath, [join(APP, "backend", "sabun-miru-app.mjs")], {
    env: {
      PATH: process.env["PATH"] ?? "",
      PORT: String(port),
      HOST: "127.0.0.1",
      KIROCREW_PROXY_SECRET: SECRET,
      KIROCREW_HOME: dataHome,
      KIROCREW_APP_NAME: "sabun-miru",
      HOME: "/nonexistent-home",
    },
    stdio: "ignore",
  });
  const backendOrigin = `http://127.0.0.1:${String(port)}`;
  for (let i = 0; i < 100; i += 1) {
    try {
      if ((await fetch(`${backendOrigin}/health`)).ok) break;
    } catch {
      // 起動を待つ
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const host = await build({
    entryPoints: [join(process.cwd(), "test", "e2e-web", "Kiro Crewへの組み込み", "app-host.ts")],
    bundle: true,
    format: "esm",
    write: false,
    external: ["/apps/*"],
  });
  const hostJs = host.outputFiles[0]?.text ?? "";
  const sessions = new Map<string, string>();
  const proxied: string[] = [];

  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      void (async () => {
        if (url.pathname === "/") {
          res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
          res.end(
            '<!doctype html><meta charset="utf-8"><div id="root" style="height:900px"></div><script type="module" src="/host.mjs"></script>',
          );
        } else if (url.pathname === "/host.mjs") {
          res.writeHead(200, { "content-type": "text/javascript" });
          res.end(hostJs);
        } else if (url.pathname === "/apps/sabun-miru/ui/index.mjs") {
          res.writeHead(200, { "content-type": "text/javascript" });
          res.end(readFileSync(join(APP, "ui", "index.mjs")));
        } else if (url.pathname === "/api/chat/slots") {
          // 本物と同じく、配列。1 つのチャットの記録には project がないので、画面は一覧を読む
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify([...sessions].map(([key, project]) => ({ key, project }))));
        } else if (url.pathname.startsWith("/api/chat/slots/")) {
          // 1 つのチャットの記録(本物は project を持たない)
          res.writeHead(200, { "content-type": "application/json" });
          res.end(
            JSON.stringify({ key: decodeURIComponent(url.pathname.slice(16)), messages: [] }),
          );
        } else if (url.pathname.startsWith("/apps/sabun-miru/api/")) {
          const target = (req.url ?? "").slice("/apps/sabun-miru".length);
          proxied.push(target);
          const body = Buffer.concat(chunks);
          const nonce = randomBytes(16).toString("hex");
          const ts = Math.floor(Date.now() / 1000);
          const method = req.method ?? "GET";
          const r = await fetch(`${backendOrigin}${target}`, {
            method,
            headers: {
              "x-kirocrew-proxy-v2": signProxyRequest(SECRET, method, target, body, ts, nonce),
              "x-kirocrew-proxy-nonce": nonce,
              "content-type": req.headers["content-type"] ?? "application/json",
            },
            ...(method === "POST" ? { body } : {}),
          });
          res.writeHead(r.status, { "content-type": "application/json" });
          res.end(Buffer.from(await r.arrayBuffer()));
        } else {
          res.writeHead(404);
          res.end();
        }
      })();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    origin: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    sessions,
    proxied,
    stop: async () => {
      backend.kill("SIGTERM");
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
