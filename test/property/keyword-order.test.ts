import { test } from "@fast-check/vitest";
import * as fc from "fast-check";
import { expect } from "vitest";
import { CATEGORIES } from "../../src/core/keyword-catalog";
import { moveCategory, readOrder, serializeOrder } from "../../src/core/keyword-order";

const known: readonly string[] = CATEGORIES;
const category = fc.constantFrom(...known);

test.prop([fc.string({ maxLength: 200 })])(
  "どんな文字でも、読んだ順は、知っている分類を 1 回ずつ含む",
  (raw) => {
    const order = readOrder(raw, known);
    expect([...order].sort()).toEqual([...known].sort());
  },
);

test.prop([fc.array(fc.oneof(category, fc.string({ maxLength: 8 })), { maxLength: 30 })])(
  "覚えた順の、知っている分類の先頭どうしの並びは、保たれる",
  (stored) => {
    const order = readOrder(JSON.stringify(stored), known);
    const firsts = [...new Set(stored.filter((s) => known.includes(s)))];
    expect(order.slice(0, firsts.length)).toEqual(firsts);
  },
);

test.prop([
  fc.array(fc.tuple(category, fc.constantFrom(-1 as const, 1 as const)), { maxLength: 30 }),
])("動かしても、分類の数と中身は変わらない。保存して読み戻すと、同じ", (moves) => {
  let order = [...known];
  for (const [id, dir] of moves) order = moveCategory(order, id, dir);
  expect([...order].sort()).toEqual([...known].sort());
  expect(readOrder(serializeOrder(order, known), known)).toEqual(order);
});

test.prop([category, fc.constantFrom(-1 as const, 1 as const)])(
  "動かして、逆に動かすと、元に戻る(端でないとき)",
  (id, dir) => {
    const moved = moveCategory([...known], id, dir);
    const changed = moved.join() !== known.join();
    const back = moveCategory(moved, id, dir === 1 ? -1 : 1);
    if (changed) expect(back).toEqual([...known]);
  },
);
