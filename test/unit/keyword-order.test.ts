import { describe, expect, it } from "vitest";
import { CATEGORIES } from "../../src/core/keyword-catalog";
import {
  moveCategory,
  positionOf,
  readOrder,
  serializeOrder,
  sortByOrder,
} from "../../src/core/keyword-order";

const known: readonly string[] = CATEGORIES;

describe("readOrder", () => {
  it("ないとき、壊れた値は、初期の順", () => {
    for (const raw of [null, "", "not json", "{}", "1", '"x"', "null", "[", "[1,2]"]) {
      expect(readOrder(raw, known)).toEqual([...known]);
    }
  });
  it("覚えた順を使い、ない分類は、初期の順で最後に足す", () => {
    const order = readOrder('["crypto","dynamic-exec"]', known);
    expect(order.slice(0, 2)).toEqual(["crypto", "dynamic-exec"]);
    expect(order.slice(2)).toEqual(known.filter((c) => c !== "crypto" && c !== "dynamic-exec"));
    expect(order).toHaveLength(known.length);
  });
  it("知らない分類、文字でない要素、重なりは、捨てる", () => {
    const order = readOrder('["legacy-x","cache",3,null,"cache","sql"]', known);
    expect(order.slice(0, 2)).toEqual(["cache", "sql"]);
    expect(order).toHaveLength(known.length);
    expect(new Set(order).size).toBe(known.length);
  });
  it("自分の分類も、知っていれば、覚えた順に入る。知らなければ、捨てる", () => {
    const withCustom = [...known, "x:自分"];
    expect(readOrder('["x:自分","sql"]', withCustom).slice(0, 2)).toEqual(["x:自分", "sql"]);
    expect(readOrder('["x:自分","sql"]', known)[0]).toBe("sql");
    expect(readOrder(null, withCustom).at(-1)).toBe("x:自分");
  });
});

describe("serializeOrder", () => {
  it("初期の順と同じなら null(覚えたものを消す)", () => {
    expect(serializeOrder([...known], known)).toBeNull();
  });
  it("違うときは、読み戻せる文字", () => {
    const order = moveCategory([...known], "cache", -1);
    const text = serializeOrder(order, known);
    expect(text).not.toBeNull();
    expect(readOrder(text, known)).toEqual(order);
  });
});

describe("moveCategory", () => {
  const base = ["a", "b", "c"];
  it("1 つ上、1 つ下に動かす", () => {
    expect(moveCategory(base, "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveCategory(base, "b", 1)).toEqual(["a", "c", "b"]);
  });
  it("端は、動かさない。知らない分類も、動かさない", () => {
    expect(moveCategory(base, "a", -1)).toEqual(base);
    expect(moveCategory(base, "c", 1)).toEqual(base);
    expect(moveCategory(base, "z", 1)).toEqual(base);
  });
  it("元の配列を、書き換えない", () => {
    const copy = [...base];
    moveCategory(copy, "b", 1);
    expect(copy).toEqual(base);
  });
});

describe("sortByOrder", () => {
  const item = (keyword: string, category: string) => ({ keyword, category });
  const items = [
    item("eval", "dynamic-exec"),
    item("exec", "dynamic-exec"),
    item("subprocess", "os-command"),
    item("md5", "crypto"),
    item("mine", "x:自分"),
    item("odd", "from-the-future"),
  ];
  it("分類の位置で並べ、同じ分類の中は、元の並びのまま", () => {
    const order = ["crypto", "os-command", "dynamic-exec", "x:自分"];
    expect(sortByOrder(items, order).map((i) => i.keyword)).toEqual([
      "md5",
      "subprocess",
      "eval",
      "exec",
      "mine",
      "odd",
    ]);
  });
  it("知らない分類は、最後(元の並びのまま)", () => {
    const order = ["os-command"];
    expect(sortByOrder(items, order).map((i) => i.keyword)).toEqual([
      "subprocess",
      "eval",
      "exec",
      "md5",
      "mine",
      "odd",
    ]);
  });
  it("元の配列を、書き換えない", () => {
    const copy = [...items];
    sortByOrder(copy, ["crypto"]);
    expect(copy).toEqual(items);
  });
});

describe("positionOf", () => {
  it("1 から始まる位置。ないときは null", () => {
    expect(positionOf(["a", "b"], "a")).toBe(1);
    expect(positionOf(["a", "b"], "b")).toBe(2);
    expect(positionOf(["a", "b"], "z")).toBeNull();
  });
});
