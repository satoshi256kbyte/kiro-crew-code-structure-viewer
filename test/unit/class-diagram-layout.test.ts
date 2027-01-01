import { describe, expect, it } from "vitest";
import { BOX_WIDTH, GAP_X, GAP_Y, layoutDiagram } from "../../src/web/class-diagram-layout";

const box = (id: string, methods = 0) => ({
  id,
  methods: Array.from({ length: methods }, () => ({ name: "m", status: "unchanged" as const })),
  moreMethods: 0,
});

describe("layoutDiagram", () => {
  it("親を上の層に、子を下の層に置く。同じ層は、横に並べる", () => {
    const out = layoutDiagram(
      [box("child"), box("parent"), box("other")],
      [{ kind: "inherits", from: "child", to: "parent" }],
    );
    const at = (id: string) => out.boxes.find((b) => b.id === id);
    expect(at("parent")?.y).toBe(at("other")?.y);
    expect(at("child")?.y ?? 0).toBeGreaterThan(at("parent")?.y ?? 0);
    expect(at("other")?.x).toBe((at("parent")?.x ?? 0) + BOX_WIDTH + GAP_X);
  });
  it("深い継承は、層を重ねる。利用の線は、層を変えない", () => {
    const out = layoutDiagram(
      [box("a"), box("b"), box("c"), box("d")],
      [
        { kind: "inherits", from: "c", to: "b" },
        { kind: "inherits", from: "b", to: "a" },
        { kind: "uses", from: "d", to: "c" },
      ],
    );
    const ys = ["a", "b", "c", "d"].map((id) => out.boxes.find((b) => b.id === id)?.y);
    expect(new Set(ys.slice(0, 3)).size).toBe(3);
    expect(ys[3]).toBe(ys[0]);
  });
  it("継承が循環していても、止まる", () => {
    const out = layoutDiagram(
      [box("a"), box("b")],
      [
        { kind: "inherits", from: "a", to: "b" },
        { kind: "inherits", from: "b", to: "a" },
      ],
    );
    expect(out.boxes).toHaveLength(2);
  });
  it("箱の高さは、メソッドの数で伸びる。層の高さは、層でいちばん高い箱に合わせる", () => {
    const out = layoutDiagram(
      [box("tall", 5), box("short", 0), box("kid")],
      [{ kind: "inherits", from: "kid", to: "short" }],
    );
    const tall = out.boxes.find((b) => b.id === "tall");
    const short = out.boxes.find((b) => b.id === "short");
    const kid = out.boxes.find((b) => b.id === "kid");
    expect(tall?.height ?? 0).toBeGreaterThan(short?.height ?? 0);
    expect(kid?.y).toBe((tall?.y ?? 0) + (tall?.height ?? 0) + GAP_Y);
    expect(out.width).toBeGreaterThanOrEqual(2 * BOX_WIDTH + GAP_X);
    expect(out.height).toBeGreaterThan(kid?.y ?? 0);
  });
  it("残りのメソッドがあれば、その行の分だけ高くする", () => {
    const a = layoutDiagram([box("a", 1)], []).boxes[0];
    const b = layoutDiagram([{ ...box("b", 1), moreMethods: 3 }], []).boxes[0];
    expect(b?.height ?? 0).toBeGreaterThan(a?.height ?? 0);
  });
  it("線は、上の箱の下端と、下の箱の上端を結ぶ。同じ層は、横の端を結ぶ", () => {
    const out = layoutDiagram(
      [box("p"), box("c"), box("u")],
      [
        { kind: "inherits", from: "c", to: "p" },
        { kind: "uses", from: "p", to: "u" },
      ],
    );
    const [inh, use] = out.edges;
    const p = out.boxes.find((b) => b.id === "p");
    const c = out.boxes.find((b) => b.id === "c");
    const u = out.boxes.find((b) => b.id === "u");
    expect(inh).toMatchObject({ kind: "inherits", x1: (c?.x ?? 0) + BOX_WIDTH / 2, y1: c?.y });
    expect(inh?.y2).toBe((p?.y ?? 0) + (p?.height ?? 0));
    expect(use?.x1).toBe((p?.x ?? 0) + BOX_WIDTH);
    expect(use?.x2).toBe(u?.x);
  });
  it("左向きの同じ層の線と、下向きの線", () => {
    const out = layoutDiagram(
      [box("p"), box("u"), box("c")],
      [
        { kind: "uses", from: "u", to: "p" },
        { kind: "inherits", from: "c", to: "p" },
        { kind: "uses", from: "p", to: "c" },
      ],
    );
    const p = out.boxes.find((b) => b.id === "p");
    const u = out.boxes.find((b) => b.id === "u");
    const c = out.boxes.find((b) => b.id === "c");
    expect(out.edges[0]).toMatchObject({ x1: u?.x, x2: (p?.x ?? 0) + BOX_WIDTH });
    expect(out.edges[2]).toMatchObject({ y1: (p?.y ?? 0) + (p?.height ?? 0), y2: c?.y });
  });
  it("箱がない線は、描かない。箱がなければ、大きさは 0", () => {
    const out = layoutDiagram([], [{ kind: "uses", from: "x", to: "y" }]);
    expect(out).toEqual({ boxes: [], edges: [], width: 0, height: 0 });
  });
});
