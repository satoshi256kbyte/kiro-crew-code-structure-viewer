import { basename } from "node:path";
import { serve, type ServerType } from "@hono/node-server";
import { createClassParser } from "../adapters/class-parser";
import { createGitPort } from "../adapters/git";
import { createHclParser } from "../adapters/hcl-parser";
import { createTemplateParser } from "../adapters/template-parser";
import { createRepoLayoutPort } from "../adapters/repo-layout";
import { createWorkTreePort } from "../adapters/work-tree";
import { readListenConfig, readTargetConfig } from "../core/config";
import { findRepoRoot, realRoots, resolveRepo } from "../core/repo-resolver";
import { buildWorktrees, problemWorktrees } from "../core/worktrees";
import { createApp } from "./app";

export function startServer(env: Readonly<Record<string, string | undefined>>): ServerType {
  const { port, host } = readListenConfig(env);
  const { targetRepo, webRoot } = readTargetConfig(env);
  const layout = createRepoLayoutPort();
  // 開いてよいのは、渡されたフォルダーと、それが属するリポジトリの根だけ
  const locate = async (target: string) => {
    const root = await findRepoRoot(layout, target);
    const allowed = await realRoots(layout, root === null ? [target] : [target, root]);
    return { allowed, found: await resolveRepo(layout, target, allowed) };
  };
  const git = targetRepo === null ? null : createGitPort(targetRepo);
  const workTree = targetRepo === null ? null : createWorkTreePort(targetRepo);
  const app = createApp({
    webRoot,
    ...(targetRepo === null || git === null || workTree === null
      ? {}
      : {
          git,
          tree: git,
          classParser: createClassParser(),
          hclParser: createHclParser(),
          templateParser: createTemplateParser(),
          workTree,
          fileTimes: workTree,
          commitTimes: git,
          repoName: basename(targetRepo),
          check: async () => {
            const { found } = await locate(targetRepo);
            return found.ok ? null : found.error;
          },
          worktrees: async () => {
            const { allowed, found } = await locate(targetRepo);
            return found.ok
              ? buildWorktrees(layout, found.value, allowed)
              : problemWorktrees(found.error);
          },
        }),
  });
  return serve({ fetch: app.fetch, port, hostname: host });
}
