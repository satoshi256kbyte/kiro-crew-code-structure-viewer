import { describe, expect, it } from "vitest";
import { BOX_HEIGHT, BOX_WIDTH, GAP_X, GAP_Y, layoutIac } from "../../src/web/iac-layout";

const at = (l: ReturnType<typeof layoutIac>, id: string) => l.boxes.find((b) => b.id === id);

describe("構成図の並べ方", () => {
  it("使う側が上、使われる側が下の層になる", () => {
    const l = layoutIac(
      ["a", "b", "c"],
      [
        { from: "a", to: "b" },
        { from: "b", to: "c" },
      ],
    );
    expect(at(l, "a")).toEqual({ id: "a", x: 0, y: 0 });
    expect(at(l, "b")).toEqual({ id: "b", x: 0, y: BOX_HEIGHT + GAP_Y });
    expect(at(l, "c")).toEqual({ id: "c", x: 0, y: 2 * (BOX_HEIGHT + GAP_Y) });
    expect(l.height).toBe(3 * BOX_HEIGHT + 2 * GAP_Y);
    expect(l.width).toBe(BOX_WIDTH);
  });

  it("層は、使っている側のうち、いちばん深いものの、次になる", () => {
    const l = layoutIac(
      ["a", "b", "c"],
      [
        { from: "a", to: "b" },
        { from: "b", to: "c" },
        { from: "a", to: "c" },
      ],
    );
    expect(at(l, "c")?.y).toBe(2 * (BOX_HEIGHT + GAP_Y));
  });

  it("同じ層は、横に並ぶ。線のない箱は、出す順のまま", () => {
    const l = layoutIac(["a", "b", "c"], []);
    expect(l.boxes.map((b) => [b.x, b.y])).toEqual([
      [0, 0],
      [BOX_WIDTH + GAP_X, 0],
      [2 * (BOX_WIDTH + GAP_X), 0],
    ]);
    expect(l.width).toBe(3 * BOX_WIDTH + 2 * GAP_X);
  });

  it("下の層は、使っている側の位置の平均の順に並ぶ", () => {
    const l = layoutIac(
      ["a1", "a2", "b1", "b2"],
      [
        { from: "a1", to: "b2" },
        { from: "a2", to: "b1" },
      ],
    );
    expect(at(l, "b2")?.x).toBe(0);
    expect(at(l, "b1")?.x).toBe(BOX_WIDTH + GAP_X);
  });

  it("線は、使う側の下の真ん中から、使われる側の上の真ん中へ", () => {
    const l = layoutIac(["a", "b"], [{ from: "a", to: "b" }]);
    expect(l.edges).toEqual([
      {
        from: "a",
        to: "b",
        x1: BOX_WIDTH / 2,
        y1: BOX_HEIGHT,
        x2: BOX_WIDTH / 2,
        y2: BOX_HEIGHT + GAP_Y,
      },
    ]);
  });

  it("循環は、途中で切る。使う側が下に来る線は、下の箱の上から、上の箱の下へ引く", () => {
    const l = layoutIac(
      ["a", "b"],
      [
        { from: "a", to: "b" },
        { from: "b", to: "a" },
      ],
    );
    // 空の層は、飛ばす。b が上、a が下になる
    expect(at(l, "b")?.y).toBe(0);
    expect(at(l, "a")?.y).toBe(BOX_HEIGHT + GAP_Y);
    expect(l.edges.find((e) => e.from === "b")).toMatchObject({
      y1: BOX_HEIGHT,
      y2: BOX_HEIGHT + GAP_Y,
    });
    expect(l.edges.find((e) => e.from === "a")).toMatchObject({
      y1: BOX_HEIGHT + GAP_Y,
      y2: BOX_HEIGHT,
    });
  });

  it("自分自身への線と、ないものへの線は、引かない。空なら、大きさは 0", () => {
    const l = layoutIac(
      ["a"],
      [
        { from: "a", to: "a" },
        { from: "a", to: "nope" },
      ],
    );
    expect(l.edges).toEqual([]);
    expect(layoutIac([], [])).toEqual({ boxes: [], edges: [], width: 0, height: 0 });
  });
});
