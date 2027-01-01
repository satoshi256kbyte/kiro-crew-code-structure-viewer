import { serve, type ServerType } from "@hono/node-server";
import { readListenConfig } from "../core/config";
import { createApp } from "./app";

export function startServer(env: Readonly<Record<string, string | undefined>>): ServerType {
  const { port, host } = readListenConfig(env);
  return serve({ fetch: createApp().fetch, port, hostname: host });
}
