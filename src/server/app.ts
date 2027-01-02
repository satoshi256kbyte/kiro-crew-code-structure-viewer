import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { loadChangeTree } from "../core/change-tree-service";
import { loadClassDiagram } from "../core/class-diagram-service";
import { loadIacDiagram } from "../core/iac-diagram-service";
import { loadFileDiff } from "../core/file-diff-service";
import { LIMITS, validateSettings } from "../core/keyword-settings";
import { loadKeywords } from "../core/keywords-service";
import { loadMetrics } from "../core/metrics-service";
import type {
  ClassParserPort,
  CommitTimePort,
  FileTimePort,
  GitPort,
  HclParserPort,
  TreeListPort,
  TemplateParserPort,
  WorkListPort,
  WorkTreePort,
} from "../core/ports";
import type { Problem } from "../core/repo-layout";
import { problemWorktrees, type WorktreesResponse } from "../core/worktrees";

export interface AppOptions {
  /** 対象のリポジトリを読む口。なければ、API は 503。 */
  readonly git?: GitPort;
  /** ファイルの文字から、クラスを読み取る口。なければ、クラス図の API は 503。 */
  readonly classParser?: ClassParserPort;
  /** ファイルの一覧を読む口。なければ、IaC の構成図の API は 503。 */
  readonly tree?: TreeListPort;
  /** Terraform のファイルの文字から、ブロックを読み取る口。なければ、IaC の構成図の API は 503。 */
  readonly hclParser?: HclParserPort;
  /** CloudFormation のテンプレート(JSON、YAML)の文字から、値を読み取る口。なければ、構成図は、Terraform だけ。 */
  readonly templateParser?: TemplateParserPort;
  /**
   * 作業中のフォルダーのファイル(指標のレポート、CDK の `cdk.out`)を読む口。なければ、指標の API は 503。
   * 構成図は、`listWorkFiles` があるときだけ、作業中のフォルダーの `cdk.out` を読む。
   */
  readonly workTree?: WorkTreePort & Partial<WorkListPort>;
  /** 作業中のフォルダーのファイルの更新時刻を読む口。なければ、作業中のフォルダーのレポートの鮮度は、見ない。 */
  readonly fileTimes?: FileTimePort;
  /** コミットの時刻を読む口。なければ、コミットされたレポートと `cdk.out` の鮮度は、見ない。 */
  readonly commitTimes?: CommitTimePort;
  /** 画面に出す、対象の名前。 */
  readonly repoName?: string;
  /** 画面のファイルの場所。なければ、画面は配らない。 */
  readonly webRoot?: string;
  /** 対象を開けない理由(作業ツリーの元のリポジトリが見えない、など)。なければ null。あれば、データの API は 503 を返す。 */
  readonly check?: () => Promise<Problem | null>;
  /** 作業ツリーの一覧。なければ、`/api/worktrees` は 503。 */
  readonly worktrees?: () => Promise<WorktreesResponse>;
}

export function createApp(options: AppOptions = {}): Hono {
  const app = new Hono();
  app.use("*", async (c, next) => {
    await next();
    c.header("Content-Security-Policy", "default-src 'self'");
    c.header("X-Content-Type-Options", "nosniff");
  });
  app.get("/healthz", (c) => c.json({ status: "ok" }));

  // 開けない理由があるときは、git を動かさずに、理由を返す(500 にしない)。`/api/worktrees` は、理由も含めて返すので、通す
  app.use("/api/*", async (c, next) => {
    if (c.req.path === "/api/worktrees" || options.check === undefined) return next();
    const problem = await options.check();
    if (problem === null) return next();
    c.header("Cache-Control", "no-store");
    return c.json({ error: problem }, 503);
  });

  app.get("/api/worktrees", async (c) => {
    c.header("Cache-Control", "no-store");
    const { check, worktrees } = options;
    const problem = check === undefined ? null : await check();
    if (problem !== null) return c.json(problemWorktrees(problem));
    if (worktrees === undefined) return c.json({ error: "no-target" }, 503);
    return c.json(await worktrees());
  });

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

  app.get("/api/class-diagram", async (c) => {
    c.header("Cache-Control", "no-store");
    const { git, classParser } = options;
    if (git === undefined || classParser === undefined) return c.json({ error: "no-target" }, 503);
    try {
      const result = await loadClassDiagram(git, classParser, c.req.query("ref"));
      return result.ok ? c.json(result.value) : c.json({ error: result.error }, 400);
    } catch {
      // git の出力や、理由の文は、ソースの中身を含みうるので、返さない(constitution II)
      return c.json({ error: "git-failed" }, 500);
    }
  });

  app.get("/api/iac-diagram", async (c) => {
    c.header("Cache-Control", "no-store");
    const { git, tree, hclParser } = options;
    if (git === undefined || tree === undefined || hclParser === undefined) {
      return c.json({ error: "no-target" }, 503);
    }
    try {
      const result = await loadIacDiagram(git, tree, hclParser, c.req.query("ref"), {
        source: c.req.query("source"),
        templateParser: options.templateParser,
        workTree: options.workTree,
        fileTimes: options.fileTimes,
        commitTimes: options.commitTimes,
      });
      return result.ok ? c.json(result.value) : c.json({ error: result.error }, 400);
    } catch {
      // git の出力や、理由の文は、ソースの中身を含みうるので、返さない(constitution II)
      return c.json({ error: "git-failed" }, 500);
    }
  });

  app.get("/api/metrics", async (c) => {
    c.header("Cache-Control", "no-store");
    const { git, workTree } = options;
    if (git === undefined || workTree === undefined) return c.json({ error: "no-target" }, 503);
    try {
      const result = await loadMetrics(git, workTree, c.req.query("ref"), {
        fileTimes: options.fileTimes,
        commitTimes: options.commitTimes,
      });
      return result.ok ? c.json(result.value) : c.json({ error: result.error }, 400);
    } catch {
      // git の出力や、レポートの中身は、ソースの中身を含みうるので、返さない(constitution II)
      return c.json({ error: "git-failed" }, 500);
    }
  });

  app.get("/api/keywords", async (c) => {
    c.header("Cache-Control", "no-store");
    const { git } = options;
    if (git === undefined) return c.json({ error: "no-target" }, 503);
    try {
      const result = await loadKeywords(git, c.req.query("ref"));
      return result.ok ? c.json(result.value) : c.json({ error: result.error }, 400);
    } catch {
      // git の出力や、ソースの中身は返さない(constitution II)
      return c.json({ error: "git-failed" }, 500);
    }
  });

  // 利用者が編集した一覧で数える。対象には書かず、読むだけ(本文が、URL に載せるには長くなりうるので、POST)
  app.post("/api/keywords", async (c) => {
    c.header("Cache-Control", "no-store");
    const { git } = options;
    if (git === undefined) return c.json({ error: "no-target" }, 503);
    // JSON だけを受ける。別のサイトからの単純な送信(text/plain など)は、ここで止まる
    const type = (c.req.header("content-type") ?? "").split(";")[0]?.trim().toLowerCase();
    if (type !== "application/json") return c.json({ error: "unsupported-media-type" }, 415);
    const declared = Number(c.req.header("content-length") ?? "0");
    if (declared > LIMITS.bodyMax) return c.json({ error: "invalid-settings" }, 400);
    const body = await c.req.text();
    let input: unknown;
    try {
      if (body.length > LIMITS.bodyMax) throw new Error("too large");
      input = JSON.parse(body);
    } catch {
      return c.json({ error: "invalid-settings" }, 400);
    }
    const checked = validateSettings(input);
    // 入力の中身は、返さない(constitution II)
    if (!checked.ok) return c.json({ error: "invalid-settings" }, 400);
    try {
      const result = await loadKeywords(git, c.req.query("ref"), checked.value);
      return result.ok ? c.json(result.value) : c.json({ error: result.error }, 400);
    } catch {
      return c.json({ error: "git-failed" }, 500);
    }
  });

  if (options.webRoot !== undefined) {
    app.get("/", serveStatic({ root: options.webRoot, path: "index.html" }));
    app.use("/assets/*", serveStatic({ root: options.webRoot }));
  }
  return app;
}
