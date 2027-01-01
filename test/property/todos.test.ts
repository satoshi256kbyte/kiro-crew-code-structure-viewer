import { test } from "@fast-check/vitest";
import * as fc from "fast-check";
import { expect } from "vitest";
import { countTodos } from "../../src/core/todos";

const mark = fc.constantFrom("TODO", "FIXME", "HACK", "XXX", "todo", "Fixme");

test.prop([fc.array(mark, { maxLength: 20 })])(
  "区切りで並べた印の数と、数えた数が一致する",
  (marks) => {
    expect(countTodos(marks.join(" "))).toBe(marks.length);
  },
);

test.prop([fc.string({ maxLength: 200 }), fc.string({ maxLength: 200 })])(
  "文字を足しても、数は減らない。0 以上の整数",
  (a, b) => {
    const n = countTodos(a);
    expect(Number.isInteger(n) && n >= 0).toBe(true);
    expect(countTodos(a + " " + b)).toBeGreaterThanOrEqual(n);
  },
);

test.prop([fc.string({ maxLength: 200 })])("大文字にしても、小文字にしても、同じ数", (text) => {
  expect(countTodos(text.toUpperCase())).toBe(countTodos(text.toLowerCase()));
});
