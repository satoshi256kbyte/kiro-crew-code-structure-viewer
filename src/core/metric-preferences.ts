// 「使わない」と選んだ、言語と指標の組の、保存する文字の作り方と読み方。保存そのもの(ブラウザの localStorage)は、画面が行う。
// サーバーにも、対象のリポジトリにも、書かない(constitution I、VI)。
import { LANGUAGES, type Language } from "./metric-catalog";
import { FILE_METRICS, type FileMetricId } from "./metrics";

const KEY_PREFIX = "rsv.hidden-metrics:";

/** 保存の鍵。対象の名前(変更ツリーの `repo`)ごとに分ける。 */
export const storageKey = (repo: string): string => `${KEY_PREFIX}${repo}`;

export const hiddenKey = (language: Language, metric: FileMetricId): string =>
  `${language}:${metric}`;

const VALID = new Set(LANGUAGES.flatMap((l) => FILE_METRICS.map((m) => hiddenKey(l, m))));

/** 保存した文字から、集まりを作る。読めないもの、知らない組は、読み捨てる。 */
export function parseHidden(raw: string | null): Set<string> {
  if (raw === null) return new Set();
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return new Set();
  }
  if (!Array.isArray(json)) return new Set();
  return new Set(
    (json as unknown[]).filter((v): v is string => typeof v === "string" && VALID.has(v)),
  );
}

/** 保存する文字。並びを決めて、同じ集まりは同じ文字になる。 */
export const serializeHidden = (hidden: ReadonlySet<string>): string =>
  JSON.stringify([...hidden].sort());

export const hide = (hidden: ReadonlySet<string>, key: string): Set<string> =>
  new Set([...hidden, key]);

export const show = (hidden: ReadonlySet<string>, key: string): Set<string> =>
  new Set([...hidden].filter((k) => k !== key));
