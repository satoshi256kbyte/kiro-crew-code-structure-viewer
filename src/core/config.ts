// 環境変数から、待ち受けの設定を読む。値が正しくないときは、既定に戻す。
export const DEFAULT_PORT = 8080;
export const DEFAULT_HOST = "127.0.0.1";

export function parsePort(value: string | undefined): number {
  if (value === undefined || !/^\d{1,5}$/.test(value)) return DEFAULT_PORT;
  const port = Number(value);
  return port >= 1 && port <= 65535 ? port : DEFAULT_PORT;
}

export interface ListenConfig {
  readonly port: number;
  readonly host: string;
}

export function readListenConfig(env: Readonly<Record<string, string | undefined>>): ListenConfig {
  const host = env["BIND_HOST"];
  return {
    port: parsePort(env["PORT"]),
    host: host === undefined || host === "" ? DEFAULT_HOST : host,
  };
}
