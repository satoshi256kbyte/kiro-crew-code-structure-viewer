import { basename } from "node:path";
import { serve, type ServerType } from "@hono/node-server";
import { createClassParser } from "../adapters/class-parser";
import { createGitPort } from "../adapters/git";
import { readListenConfig, readTargetConfig } from "../core/config";
import { createApp } from "./app";

export function startServer(env: Readonly<Record<string, string | undefined>>): ServerType {
  const { port, host } = readListenConfig(env);
  const { targetRepo, webRoot } = readTargetConfig(env);
  const app = createApp({
    webRoot,
    ...(targetRepo === null
      ? {}
      : {
          git: createGitPort(targetRepo),
          classParser: createClassParser(),
          repoName: basename(targetRepo),
        }),
  });
  return serve({ fetch: app.fetch, port, hostname: host });
}
