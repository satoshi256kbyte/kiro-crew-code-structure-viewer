import { test } from "@fast-check/vitest";
import * as fc from "fast-check";
import { expect } from "vitest";
import { parsePort } from "../../src/core/config";

test.prop([fc.string()])("どんな文字列でも、1 から 65535 の番号を返す", (value) => {
  const port = parsePort(value);
  expect(Number.isInteger(port)).toBe(true);
  expect(port).toBeGreaterThanOrEqual(1);
  expect(port).toBeLessThanOrEqual(65535);
});

test.prop([fc.integer({ min: 1, max: 65535 })])("正しい番号は、そのまま返す", (n) => {
  expect(parsePort(String(n))).toBe(n);
});
