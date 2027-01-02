// 構成図の並べ方。使う側を上の層、使われる側を下の層に置き、同じ層は横に並べる。決まった順序で並べる(図のライブラリは使わない)。
export const BOX_WIDTH = 220;
export const BOX_HEIGHT = 72;
export const GAP_X = 40;
export const GAP_Y = 56;

interface EdgeInput {
  readonly from: string;
  readonly to: string;
}

export interface PlacedBox {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

export interface PlacedEdge {
  readonly from: string;
  readonly to: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export interface IacLayout {
  readonly boxes: readonly PlacedBox[];
  readonly edges: readonly PlacedEdge[];
  readonly width: number;
  readonly height: number;
}

/**
 * `ids` は、出す順(変更したものが先)。層は、使っている側をたどった深さ。循環は、たどっている途中のものを 0 として切る。
 * 同じ層では、使っている側の並びの平均の位置が小さいものを先にする(線の交差を減らす、1 回だけの工夫)。同じなら、`ids` の順。
 */
export function layoutIac(ids: readonly string[], edges: readonly EdgeInput[]): IacLayout {
  const known = new Set(ids);
  const users = new Map<string, string[]>();
  for (const e of edges) {
    if (!known.has(e.from) || !known.has(e.to) || e.from === e.to) continue;
    users.set(e.to, [...(users.get(e.to) ?? []), e.from]);
  }
  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  const depthOf = (id: string): number => {
    const cached = depth.get(id);
    if (cached !== undefined) return cached;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const list = users.get(id) ?? [];
    const d = list.length === 0 ? 0 : Math.max(...list.map((u) => depthOf(u) + 1));
    visiting.delete(id);
    depth.set(id, d);
    return d;
  };

  const layers: string[][] = [];
  for (const id of ids) (layers[depthOf(id)] ??= []).push(id);

  const position = new Map<string, number>();
  const placed = new Map<string, PlacedBox>();
  let y = 0;
  let width = 0;
  // 空の層(線の先の箱がない)は、飛ばす
  for (const layer of Object.values(layers)) {
    const index = new Map(layer.map((id, i) => [id, i] as const));
    const center = (id: string): number => {
      const above = (users.get(id) ?? [])
        .map((u) => position.get(u))
        .filter((p) => p !== undefined);
      return above.length === 0
        ? (index.get(id) ?? 0)
        : above.reduce((a, b) => a + b, 0) / above.length;
    };
    const ordered = [...layer].sort(
      (a, b) => center(a) - center(b) || (index.get(a) ?? 0) - (index.get(b) ?? 0),
    );
    ordered.forEach((id, i) => {
      position.set(id, i);
      placed.set(id, { id, x: i * (BOX_WIDTH + GAP_X), y });
    });
    width = Math.max(width, ordered.length * (BOX_WIDTH + GAP_X) - GAP_X);
    y += BOX_HEIGHT + GAP_Y;
  }

  const placedEdges: PlacedEdge[] = [];
  for (const e of edges) {
    const a = placed.get(e.from);
    const b = placed.get(e.to);
    if (a === undefined || b === undefined || a.id === b.id) continue;
    const mid = (p: PlacedBox): number => p.x + BOX_WIDTH / 2;
    // 循環を切ったときだけ、使う側が、使われる側より下に来る。そのときは、下の箱の上から、上の箱の下へ引く
    if (a.y <= b.y) {
      placedEdges.push({ ...e, x1: mid(a), y1: a.y + BOX_HEIGHT, x2: mid(b), y2: b.y });
    } else {
      placedEdges.push({ ...e, x1: mid(a), y1: a.y, x2: mid(b), y2: b.y + BOX_HEIGHT });
    }
  }

  return {
    boxes: ids.map((id) => placed.get(id)).filter((p) => p !== undefined),
    edges: placedEdges,
    width,
    height: placed.size === 0 ? 0 : y - GAP_Y,
  };
}
