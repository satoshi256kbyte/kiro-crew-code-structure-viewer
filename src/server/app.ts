import { Hono } from "hono";

const SHELL = `<!doctype html>
<html lang="ja">
<head><meta charset="utf-8"><title>Kiro Crew Code Structure Viewer</title></head>
<body><h1>Kiro Crew Code Structure Viewer</h1><p>準備中</p></body>
</html>`;

// 画面の枠と /healthz だけを出す土台。機能は Spec Kit の順番で足す。
export function createApp(): Hono {
  const app = new Hono();
  app.use("*", async (c, next) => {
    await next();
    c.header("Content-Security-Policy", "default-src 'self'");
    c.header("X-Content-Type-Options", "nosniff");
  });
  app.get("/healthz", (c) => c.json({ status: "ok" }));
  app.get("/", (c) => c.html(SHELL));
  return app;
}
