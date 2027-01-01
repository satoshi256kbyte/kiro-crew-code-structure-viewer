// App の設定(許す範囲)。App のデータのフォルダーの `settings.json` を読むだけ。書かない。
// 形: {"allowedRoots": ["/home/u/work"]}。ない、壊れている、空のときは、利用者のホームのフォルダーだけを許す。
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export interface AppSettings {
  readonly allowedRoots: readonly string[];
}

const MAX_ROOTS = 50;

/** 設定の文字を読む。絶対パスでない、NUL を含む、4096 文字を超える項目は、捨てる。 */
export function parseSettings(text: string | null, home: string): AppSettings {
  const fallback = { allowedRoots: home.startsWith("/") ? [home] : [] };
  if (text === null) return fallback;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return fallback;
  }
  const roots = (data as { allowedRoots?: unknown } | null)?.allowedRoots;
  if (!Array.isArray(roots)) return fallback;
  const kept = roots
    .filter(
      (r): r is string =>
        typeof r === "string" && r.startsWith("/") && !r.includes("\0") && r.length <= 4096,
    )
    .slice(0, MAX_ROOTS);
  return kept.length === 0 ? fallback : { allowedRoots: kept };
}

/** App のデータのフォルダー(`$KIROCREW_HOME/apps/<名前>/data`)。わからなければ null。 */
export function dataDirOf(env: Readonly<Record<string, string | undefined>>): string | null {
  const home = env["KIROCREW_HOME"];
  const name = env["KIROCREW_APP_NAME"];
  if (home === undefined || !home.startsWith("/") || name === undefined) return null;
  if (!/^[a-z][a-z0-9-]{0,63}$/.test(name)) return null;
  return join(home, "apps", name, "data");
}

export async function loadSettings(
  env: Readonly<Record<string, string | undefined>>,
): Promise<AppSettings> {
  const dir = dataDirOf(env);
  let text: string | null = null;
  if (dir !== null) {
    try {
      text = await readFile(join(dir, "settings.json"), "utf8");
    } catch {
      text = null;
    }
  }
  return parseSettings(text, env["HOME"] ?? "");
}
