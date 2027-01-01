import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { loadChangeTree } from "../core/change-tree-service";
import { loadFileDiff } from "../core/file-diff-service";
import type { GitPort } from "../core/ports";

export interface AppOptions {
  /** 対象のリポジトリを読む口。なければ、API は 503。 */
  readonly git?: GitPort;
  /** 画面に出す、対象の名前。 */
  readonly repoName?: string;
  /** 画面のファイルの場所。なければ、画面は配らない。 */
  readonly webRoot?: string;
}

export function createApp(options: AppOptions = {}): Hono {
  const app = new Hono();
  app.use("*", async (c, next) => {
    await next();
    c.header("Content-Security-Policy", "default-src 'self'");
    c.header("X-Content-Type-Options", "nosniff");
  });
  app.get("/healthz", (c) => c.json({ status: "ok" }));

  app.get("/api/change-tree", async (c) => {
    c.header("Cache-Control", "no-store");
    const { git, repoName } = options;
    if (git === undefined) return c.json({ error: "no-target" }, 503);
    try {
      const result = await loadChangeTree(git, repoName ?? "", c.req.query("ref"));
      return result.ok ? c.json(result.value) : c.json({ error: result.error }, 400);
    } catch {
      // git の出力や、理由の文は、ソースの中身を含みうるので、返さない(constitution II)
      return c.json({ error: "git-failed" }, 500);
    }
  });

  app.get("/api/file-diff", async (c) => {
    c.header("Cache-Control", "no-store");
    const { git } = options;
    if (git === undefined) return c.json({ error: "no-target" }, 503);
    try {
      const result = await loadFileDiff(
        git,
        c.req.query("ref"),
        c.req.query("path"),
        c.req.query("view"),
      );
      if (result.ok) return c.json(result.value);
      return c.json({ error: result.error }, result.error === "not-changed" ? 404 : 400);
    } catch {
      // git の出力や、理由の文は、ソースの中身を含みうるので、返さない(constitution II)
      return c.json({ error: "git-failed" }, 500);
    }
  });

  if (options.webRoot !== undefined) {
    app.get("/", serveStatic({ root: options.webRoot, path: "index.html" }));
    app.use("/assets/*", serveStatic({ root: options.webRoot }));
  }
  return app;
}
