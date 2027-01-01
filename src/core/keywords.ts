// 注意キーワードを数える、増減と色を決める、上位を選ぶ。ファイルの読み書きも、画面の文字もない(docs/機能-注意キーワード.md)。
import { DEFAULT_CATALOG, countLowered, type Catalog } from "./keyword-settings";
import type { Language } from "./metrics";

/** ファイルの行に出す、上位の数。 */
export const ROW_CAP = 3;
/** ブランチ全体のまとめに出す、上位の数。 */
export const SUMMARY_CAP = 5;

export interface KeywordCount {
  readonly keyword: string;
  readonly category: string;
  /** 選んだブランチの数。 */
  readonly head: number;
  /** 基準から分かれたところの数。 */
  readonly base: number;
}

export type ChangeTone = "red" | "green" | "gray";

/**
 * 言語の文字から、キーワードごとの、出てきた数を数える。0 のものは含めない。当たった文字そのものは、持たない。
 * 大文字と小文字は区別しない。`catalog` は、編集を反映した一覧(なければ、標準の一覧)。
 */
export function countKeywords(
  language: Language,
  text: string,
  catalog: Catalog = DEFAULT_CATALOG,
): Map<string, number> {
  const counts = new Map<string, number>();
  let lowered: string | null = null;
  for (const entry of catalog.entries) {
    const matcher = entry.matchers[language];
    if (matcher === undefined) continue;
    let found: number;
    if (typeof matcher === "string") {
      lowered ??= text.toLowerCase();
      found = countLowered(lowered, matcher);
    } else {
      found = text.match(matcher)?.length ?? 0;
    }
    if (found > 0) counts.set(entry.id, found);
  }
  return counts;
}

const rankIn = (catalog: Catalog, keyword: string): number =>
  catalog.rank.get(keyword) ?? Number.MAX_SAFE_INTEGER;

/** 選んだブランチと基準の数を合わせる。どちらかが 1 以上のものだけ、危険度の順に返す。 */
export function combineCounts(
  head: ReadonlyMap<string, number>,
  base: ReadonlyMap<string, number>,
  catalog: Catalog = DEFAULT_CATALOG,
): KeywordCount[] {
  const names = new Set([...head.keys(), ...base.keys()]);
  return [...names]
    .sort((a, b) => rankIn(catalog, a) - rankIn(catalog, b))
    .map((keyword) => ({
      keyword,
      category: catalog.categoryOf.get(keyword) ?? "",
      head: head.get(keyword) ?? 0,
      base: base.get(keyword) ?? 0,
    }));
}

/** ファイルごとの数を、名前ごとに合計する。危険度の順に返す。 */
export function sumCounts(
  lists: readonly (readonly KeywordCount[])[],
  catalog: Catalog = DEFAULT_CATALOG,
): KeywordCount[] {
  const totals = new Map<string, KeywordCount>();
  for (const item of lists.flat()) {
    const found = totals.get(item.keyword);
    totals.set(
      item.keyword,
      found === undefined
        ? item
        : { ...found, head: found.head + item.head, base: found.base + item.base },
    );
  }
  return [...totals.values()].sort(
    (a, b) => rankIn(catalog, a.keyword) - rankIn(catalog, b.keyword),
  );
}

/** 増えたら赤、減ったら緑、同じなら灰色(危険な書き方は、少ないほど良い)。 */
export function toneOf(head: number, base: number): ChangeTone {
  if (head > base) return "red";
  return head < base ? "green" : "gray";
}

/** 増減の文字。`▲n`、`▼n`、`±0`。 */
export function formatChange(head: number, base: number): string {
  if (head > base) return `▲${String(head - base)}`;
  return head < base ? `▼${String(base - head)}` : "±0";
}

/** 並びのまま、上限までを選ぶ。省いた数も返す。 */
export function pickTop<T>(items: readonly T[], cap: number): { shown: T[]; omitted: number } {
  return { shown: items.slice(0, cap), omitted: Math.max(0, items.length - cap) };
}
