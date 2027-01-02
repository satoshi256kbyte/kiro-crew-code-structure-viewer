// App のバックエンドの組み立て。待ち受けは、ゲートウェイが渡す 127.0.0.1 と PORT だけ。
import { createServer, type Server } from "node:http";
import { basename } from "node:path";
import { createClassParser, type ParserAssets } from "../adapters/class-parser";
import { createGitPort } from "../adapters/git";
import { createHclParser } from "../adapters/hcl-parser";
import { createTemplateParser } from "../adapters/template-parser";
import { createRepoLayoutPort } from "../adapters/repo-layout";
import { createWorkTreePort } from "../adapters/work-tree";
import { resolveBase } from "../core/change-tree";
import { createApp } from "../server/app";
import { createWorkspace, type Workspace } from "../mcp/workspace";
import { createHandler, type HandlerRequest } from "./handler";
import { createProxyVerifier } from "./proxy-auth";
import { loadSettings } from "./settings";

export interface AppBackendOptions {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly parserAssets?: ParserAssets;
}

const MAX_READ = 128 * 1024;

/** 設定を読み直して、開いてよい場所を持つ。設定は、要求ごとに読む(書き換えが、再起動なしで効く)。 */
function workspaceFactory(options: AppBackendOptions): () => Promise<Workspace> {
  const layout = createRepoLayoutPort();
  const classParser = createClassParser(options.parserAssets);
  const hclParser = createHclParser(options.parserAssets);
  const templateParser = createTemplateParser();
  return async () => {
    const { allowedRoots } = await loadSettings(options.env);
    return createWorkspace({
      layout,
      createApi: (location) => {
        const git = createGitPort(location.root);
        const workTree = createWorkTreePort(location.root);
        return createApp({
          git,
          tree: git,
          classParser,
          hclParser,
          templateParser,
          workTree,
          fileTimes: workTree,
          commitTimes: git,
          repoName: basename(location.root),
        });
      },
      configuredRoots: allowedRoots,
      defaultRepo: allowedRoots[0] ?? "/nonexistent-sabun-miru",
      startDir: "/nonexistent-sabun-miru",
      clientRoots: () => Promise.resolve([]),
    });
  };
}

export function startAppBackend(options: AppBackendOptions): Server {
  const handle = createHandler({
    verify: createProxyVerifier(options.env["KIROCREW_PROXY_SECRET"] ?? ""),
    workspace: workspaceFactory(options),
    baseOf: async (root) => {
      const git = createGitPort(root);
      try {
        return resolveBase(await git.originHead(), await git.listBranches());
      } catch {
        return null;
      }
    },
  });
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_READ) chunks.push(chunk);
    });
    req.on("end", () => {
      const headers: Record<string, string | undefined> = {};
      for (const [key, value] of Object.entries(req.headers)) {
        headers[key] = Array.isArray(value) ? value[0] : value;
      }
      const input: HandlerRequest = {
        method: req.method ?? "GET",
        target: req.url ?? "/",
        body: size > MAX_READ ? Buffer.alloc(MAX_READ + 1) : Buffer.concat(chunks),
        headers,
      };
      handle(input)
        .then((out) => {
          res.writeHead(out.status, {
            "content-type": "application/json",
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
          });
          res.end(out.body);
        })
        .catch(() => {
          // 理由の文に、パスや中身が入りうるので、返さない(constitution II)
          res.writeHead(500, { "content-type": "application/json" });
          res.end('{"error":"internal"}');
        });
    });
  });
  const port = Number(options.env["PORT"] ?? "0");
  // ゲートウェイが渡す HOST は 127.0.0.1。それ以外は、使わない
  server.listen(Number.isInteger(port) ? port : 0, "127.0.0.1");
  return server;
}
