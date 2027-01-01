import { test } from "@fast-check/vitest";
import * as fc from "fast-check";
import { expect } from "vitest";
import {
  EMPTY_SETTINGS,
  LIMITS,
  buildCatalog,
  checkCustom,
  countLiteral,
  readSettings,
  serializeSettings,
  validateSettings,
} from "../../src/core/keyword-settings";

test.prop([fc.string({ maxLength: 300 })])(
  "どんな文字を読ませても、決まりに合う編集だけが返る",
  (raw) => {
    const read = readSettings(raw);
    expect(validateSettings(read).ok).toBe(true);
    expect(read.custom.length).toBeLessThanOrEqual(LIMITS.customMax);
  },
);

test.prop([fc.anything()])("どんな値を確かめても、例外にならない", (value) => {
  expect(() => validateSettings(value)).not.toThrow();
  expect(() => checkCustom(EMPTY_SETTINGS, value)).not.toThrow();
});

test.prop([fc.string({ maxLength: 60 }), fc.string({ maxLength: 60 })])(
  "探す文字は、文字どおり。大文字・小文字を入れ替えても、数は同じ",
  (hay, needle) => {
    const n = countLiteral(hay, needle);
    expect(countLiteral(hay.toLowerCase(), needle)).toBe(n);
    expect(countLiteral(hay, needle.toUpperCase().toLowerCase())).toBe(n);
    expect(n).toBeLessThanOrEqual(needle === "" ? 0 : hay.length);
  },
);

// 両端に、中には出ない印(\u0001、\u0002)を付けるので、探す文字は、自分と重ならない
test.prop([fc.string({ maxLength: 20 }), fc.nat(10)])(
  "探す文字を n 回つなげた文字は、n 回数える(正規表現の記号も、ただの文字)",
  (middle, n) => {
    const needle = `\u0001${middle}\u0002`;
    expect(countLiteral(needle.repeat(n), needle)).toBe(n);
  },
);

test.prop([
  fc.array(
    fc.record({
      keyword: fc.string({ minLength: 1, maxLength: 10 }),
      category: fc.constant("x:自分"),
      language: fc.constantFrom("all" as const, "python" as const, "typescript" as const),
      text: fc.string({ minLength: 1, maxLength: 10 }),
    }),
    { maxLength: 8 },
  ),
])("決まりに合う編集は、保存して読み戻すと、同じで、一覧の並びも同じ", (custom) => {
  const checked = validateSettings({ disabled: [], custom });
  fc.pre(checked.ok);
  expect(readSettings(serializeSettings(checked.value))).toEqual(checked.value);
  const catalog = buildCatalog(checked.value);
  expect(new Set(catalog.entries.map((e) => e.id)).size).toBe(catalog.entries.length);
  expect(catalog.entries.map((e) => catalog.rank.get(e.id))).toEqual(
    catalog.entries.map((_, i) => i),
  );
});
