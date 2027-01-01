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

export const DEFAULT_WEB_ROOT = "dist/web";

export interface TargetConfig {
  /** 対象のリポジトリの絶対パス。指定がなければ null。 */
  readonly targetRepo: string | null;
  /** 画面のファイルの場所。 */
  readonly webRoot: string;
}

export function readTargetConfig(env: Readonly<Record<string, string | undefined>>): TargetConfig {
  const repo = env["TARGET_REPO"];
  const webRoot = env["WEB_ROOT"];
  return {
    targetRepo: repo !== undefined && repo.startsWith("/") ? repo : null,
    webRoot: webRoot === undefined || webRoot === "" ? DEFAULT_WEB_ROOT : webRoot,
  };
}
