// 注意キーワードを数える、増減と色を決める、上位を選ぶ。ファイルの読み書きも、画面の文字もない(docs/機能-注意キーワード.md)。
import { ENTRIES, KEYWORD_CATEGORY, KEYWORD_RANK } from "./keyword-catalog";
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

/** 言語の文字から、キーワードごとの、出てきた数を数える。0 のものは含めない。当たった文字そのものは、持たない。 */
export function countKeywords(language: Language, text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const entry of ENTRIES) {
    const pattern = entry.patterns[language];
    if (pattern === undefined) continue;
    const found = text.match(pattern)?.length ?? 0;
    if (found > 0) counts.set(entry.id, found);
  }
  return counts;
}

const rankOf = (keyword: string): number => KEYWORD_RANK.get(keyword) ?? Number.MAX_SAFE_INTEGER;

/** 選んだブランチと基準の数を合わせる。どちらかが 1 以上のものだけ、危険度の順に返す。 */
export function combineCounts(
  head: ReadonlyMap<string, number>,
  base: ReadonlyMap<string, number>,
): KeywordCount[] {
  const names = new Set([...head.keys(), ...base.keys()]);
  return [...names]
    .sort((a, b) => rankOf(a) - rankOf(b))
    .map((keyword) => ({
      keyword,
      category: KEYWORD_CATEGORY.get(keyword) ?? "",
      head: head.get(keyword) ?? 0,
      base: base.get(keyword) ?? 0,
    }));
}

/** ファイルごとの数を、名前ごとに合計する。危険度の順に返す。 */
export function sumCounts(lists: readonly (readonly KeywordCount[])[]): KeywordCount[] {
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
  return [...totals.values()].sort((a, b) => rankOf(a.keyword) - rankOf(b.keyword));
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
