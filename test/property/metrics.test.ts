import { test } from "@fast-check/vitest";
import * as fc from "fast-check";
import { expect } from "vitest";
import { diffOf, judge, levelOf, METRIC_IDS, type Level } from "../../src/core/metrics";

const id = fc.constantFrom(...METRIC_IDS.filter((m) => m !== "todo"));
const value = fc.double({ min: 0, max: 1000, noNaN: true });
const RANK: Record<Level, number> = { good: 2, caution: 1, bad: 0 };

test.prop([id, value, value])("目安は、良い方へ動くほど、悪くならない", (metric, a, b) => {
  const higherBetter = metric === "coverage";
  const better = higherBetter ? Math.max(a, b) : Math.min(a, b);
  const worse = higherBetter ? Math.min(a, b) : Math.max(a, b);
  expect(RANK[levelOf(metric, better)]).toBeGreaterThanOrEqual(RANK[levelOf(metric, worse)]);
});

test.prop([id, value])("数字が同じなら、差は 0", (metric, v) => {
  expect(diffOf(metric, v, v)).toBe(0);
});

test.prop([id, value, value])("差の向きは、入れ替えると逆になる", (metric, a, b) => {
  const forward = diffOf(metric, a, b) ?? Number.NaN;
  const backward = diffOf(metric, b, a) ?? Number.NaN;
  expect(forward + backward).toBeCloseTo(0, 6);
});

test.prop([id, value, value])("色は、変化があれば、その向きで決まる", (metric, a, b) => {
  const d = diffOf(metric, a, b) ?? 0;
  const tone = judge(metric, a, b);
  if (d === 0) expect(["green", "yellow", "red"]).toContain(tone);
  else expect(tone).toBe(d > 0 === (metric === "coverage") ? "green" : "red");
});

test.prop([id, value])("基準がなければ、色は目安だけで決まる", (metric, v) => {
  const expected = { good: "green", caution: "yellow", bad: "red" } as const;
  expect(judge(metric, v, null)).toBe(expected[levelOf(metric, v)]);
});
