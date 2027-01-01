import { test } from "@fast-check/vitest";
import * as fc from "fast-check";
import { expect } from "vitest";
import { KEYWORD_RANK } from "../../src/core/keyword-catalog";
import {
  combineCounts,
  countKeywords,
  formatChange,
  pickTop,
  sumCounts,
  toneOf,
} from "../../src/core/keywords";

const ids = [...KEYWORD_RANK.keys()];
const counts = fc
  .dictionary(fc.constantFrom(...ids), fc.integer({ min: 1, max: 50 }))
  .map((o) => new Map(Object.entries(o)));

test.prop([counts, counts])("combineCounts は、危険度の順で、どちらかが 1 以上", (head, base) => {
  const out = combineCounts(head, base);
  const ranks = out.map((c) => KEYWORD_RANK.get(c.keyword) ?? -1);
  expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  expect(out.every((c) => c.head > 0 || c.base > 0)).toBe(true);
  expect(new Set([...head.keys(), ...base.keys()]).size).toBe(out.length);
});

test.prop([fc.array(fc.tuple(counts, counts), { maxLength: 6 })])(
  "sumCounts は、ファイルの合計と一致する",
  (pairs) => {
    const lists = pairs.map(([h, b]) => combineCounts(h, b));
    const total = sumCounts(lists);
    for (const t of total) {
      const heads = pairs.reduce((s, [h]) => s + (h.get(t.keyword) ?? 0), 0);
      const bases = pairs.reduce((s, [, b]) => s + (b.get(t.keyword) ?? 0), 0);
      expect(t.head).toBe(heads);
      expect(t.base).toBe(bases);
    }
    const ranks = total.map((c) => KEYWORD_RANK.get(c.keyword) ?? -1);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  },
);

test.prop([fc.nat(100), fc.nat(100)])("色と増減の文字は、向きがそろう", (head, base) => {
  const tone = toneOf(head, base);
  const text = formatChange(head, base);
  if (head > base) expect([tone, text[0]]).toEqual(["red", "▲"]);
  else if (head < base) expect([tone, text[0]]).toEqual(["green", "▼"]);
  else expect([tone, text]).toEqual(["gray", "±0"]);
  expect(formatChange(base, head).slice(1)).toBe(text.slice(1));
});

test.prop([fc.array(fc.nat(), { maxLength: 30 }), fc.integer({ min: 1, max: 10 })])(
  "pickTop は、先頭から上限まで。見せた数と省いた数の合計は、元の数",
  (items, cap) => {
    const { shown, omitted } = pickTop(items, cap);
    expect(shown).toEqual(items.slice(0, cap));
    expect(shown.length + omitted).toBe(items.length);
  },
);

test.prop([fc.string({ maxLength: 300 })])("どんな文字でも、数は 1 以上の整数", (text) => {
  for (const language of ["python", "typescript"] as const) {
    for (const n of countKeywords(language, text).values()) {
      expect(Number.isInteger(n) && n >= 1).toBe(true);
    }
  }
});
