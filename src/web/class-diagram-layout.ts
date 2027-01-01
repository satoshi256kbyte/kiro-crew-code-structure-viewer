// クラス図の並べ方。親を上の層、子を下の層に置き、同じ層は横に並べる。線の交差を減らす工夫はしない。
export const BOX_WIDTH = 200;
export const GAP_X = 40;
export const GAP_Y = 60;
const HEADER = 44;
const LINE = 18;
const PADDING = 10;

interface BoxInput {
  readonly id: string;
  readonly methods: readonly unknown[];
  readonly moreMethods: number;
}

interface RelationInput {
  readonly kind: "inherits" | "uses";
  readonly from: string;
  readonly to: string;
}

export interface PlacedBox {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly height: number;
}

export interface PlacedEdge {
  readonly kind: "inherits" | "uses";
  readonly from: string;
  readonly to: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export interface Layout {
  readonly boxes: readonly PlacedBox[];
  readonly edges: readonly PlacedEdge[];
  readonly width: number;
  readonly height: number;
}

const heightOf = (b: BoxInput): number =>
  HEADER + (b.methods.length + (b.moreMethods > 0 ? 1 : 0)) * LINE + PADDING;

export function layoutDiagram(
  boxes: readonly BoxInput[],
  relations: readonly RelationInput[],
): Layout {
  const parents = new Map<string, string[]>();
  for (const r of relations) {
    if (r.kind !== "inherits") continue;
    parents.set(r.from, [...(parents.get(r.from) ?? []), r.to]);
  }
  // 層は、継承をたどった深さ。循環は、たどっている途中のものを 0 として切る
  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  const depthOf = (id: string): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const ps = parents.get(id) ?? [];
    const d = ps.length === 0 ? 0 : Math.max(...ps.map((p) => depthOf(p) + 1));
    visiting.delete(id);
    depth.set(id, d);
    return d;
  };

  const layers: BoxInput[][] = [];
  for (const b of boxes) {
    const d = depthOf(b.id);
    (layers[d] ??= []).push(b);
  }

  const placed = new Map<string, PlacedBox>();
  let y = 0;
  let width = 0;
  // 空の層(線の先の箱がない)は、飛ばす
  for (const layer of Object.values(layers)) {
    let tallest = 0;
    layer.forEach((b, i) => {
      const height = heightOf(b);
      tallest = Math.max(tallest, height);
      placed.set(b.id, { id: b.id, x: i * (BOX_WIDTH + GAP_X), y, height });
    });
    width = Math.max(width, layer.length * (BOX_WIDTH + GAP_X) - GAP_X);
    y += tallest + GAP_Y;
  }

  const edges: PlacedEdge[] = [];
  for (const r of relations) {
    const a = placed.get(r.from);
    const b = placed.get(r.to);
    if (a === undefined || b === undefined) continue;
    const mid = (p: PlacedBox): number => p.x + BOX_WIDTH / 2;
    let points: [number, number, number, number];
    if (a.y > b.y) points = [mid(a), a.y, mid(b), b.y + b.height];
    else if (a.y < b.y) points = [mid(a), a.y + a.height, mid(b), b.y];
    else if (a.x < b.x) points = [a.x + BOX_WIDTH, a.y + HEADER / 2, b.x, b.y + HEADER / 2];
    else points = [a.x, a.y + HEADER / 2, b.x + BOX_WIDTH, b.y + HEADER / 2];
    const [x1, y1, x2, y2] = points;
    edges.push({ kind: r.kind, from: r.from, to: r.to, x1, y1, x2, y2 });
  }

  return {
    boxes: boxes.map((b) => placed.get(b.id)).filter((p) => p !== undefined),
    edges,
    width,
    height: placed.size === 0 ? 0 : y - GAP_Y,
  };
}
