import { test } from "@fast-check/vitest";
import * as fc from "fast-check";
import { expect } from "vitest";
import {
  isGeneratedPath,
  isTestPath,
  judgeFreshness,
  TOLERANCE_MS,
} from "../../src/core/freshness";

const basis = fc.constantFrom("modified" as const, "committed" as const);

test.prop([
  basis,
  fc.integer({ min: 0, max: 1_000_000_000 }),
  fc.integer({ min: 0, max: 300_000 }),
])("許す幅以内の差は、stale にならない", (b, at, gap) => {
  const state = judgeFreshness({
    basis: b,
    now: at + 10_000,
    reportAt: at,
    sourceAt: at + Math.min(gap, TOLERANCE_MS[b]),
    covered: null,
  });
  expect(state).toBeNull();
});

test.prop([
  basis,
  fc.integer({ min: 0, max: 1_000_000_000 }),
  fc.integer({ min: 1, max: 10_000_000 }),
])("許す幅を超えて前なら、stale(時刻が取れ、未来でないとき)", (b, at, over) => {
  expect(
    judgeFreshness({
      basis: b,
      now: at + 10_000,
      reportAt: at,
      sourceAt: at + TOLERANCE_MS[b] + over,
      covered: null,
    }),
  ).toBe("stale");
});

test.prop([fc.array(fc.stringMatching(/^[a-z_.]{1,8}$/), { minLength: 1, maxLength: 5 })])(
  "パスの判定は、どんなパスでも、例外を投げず、真偽を返す",
  (parts) => {
    const path = parts.join("/");
    expect(typeof isGeneratedPath(path)).toBe("boolean");
    expect(typeof isTestPath(path)).toBe("boolean");
  },
);
