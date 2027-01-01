// 分類の危険度の順(利用者が変える)。保存する文字の作り方と読み方と、並べ替え。保存そのもの(ブラウザの localStorage)は、画面が行う。
// サーバーにも、対象のリポジトリにも、書かない(constitution I、VI)。

/** 覚えた文字から、順を作る。読めない値は、初期の順。知らない分類と重なりは捨て、ない分類は、初期の順で最後に足す。 */
export function readOrder(raw: string | null, initial: readonly string[]): string[] {
  let stored: unknown[] = [];
  if (raw !== null) {
    try {
      const json: unknown = JSON.parse(raw);
      if (Array.isArray(json)) stored = json as unknown[];
    } catch {
      stored = [];
    }
  }
  const order: string[] = [];
  for (const id of stored) {
    if (typeof id === "string" && initial.includes(id) && !order.includes(id)) order.push(id);
  }
  return [...order, ...initial.filter((id) => !order.includes(id))];
}

/** 覚える文字。初期の順と同じときは null(鍵を消す)。 */
export function serializeOrder(
  order: readonly string[],
  initial: readonly string[],
): string | null {
  return order.join("\n") === initial.join("\n") ? null : JSON.stringify(order);
}

/** 1 つ上(-1)、または、1 つ下(1)に動かす。端と知らない分類は、動かさない。 */
export function moveCategory(order: readonly string[], id: string, direction: -1 | 1): string[] {
  const from = order.indexOf(id);
  const to = from + direction;
  const next = [...order];
  if (from < 0 || to < 0 || to >= order.length) return next;
  [next[from], next[to]] = [next[to] as string, next[from] as string];
  return next;
}

/** 分類の位置で並べる。同じ分類の中は、元の並びのまま。順にない分類は、最後。 */
export function sortByOrder<T extends { readonly category: string }>(
  items: readonly T[],
  order: readonly string[],
): T[] {
  const position = (category: string): number => {
    const at = order.indexOf(category);
    return at < 0 ? order.length : at;
  };
  return items
    .map((item, index) => ({ item, index, at: position(item.category) }))
    .sort((a, b) => a.at - b.at || a.index - b.index)
    .map((x) => x.item);
}

/** 1 から始まる位置。順にないときは null。 */
export function positionOf(order: readonly string[], id: string): number | null {
  const at = order.indexOf(id);
  return at < 0 ? null : at + 1;
}
