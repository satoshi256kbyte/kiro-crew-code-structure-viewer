import { test } from "@fast-check/vitest";
import * as fc from "fast-check";
import { expect } from "vitest";
import {
  bindReport,
  parseCobertura,
  parseEslint,
  parseEslintLint,
  parseJscpd,
  parseRuffLint,
  parseLcov,
  parseLizard,
  parseRadon,
  splitCsvLine,
} from "../../src/core/metric-reports";

const parsers = [parseCobertura, parseLcov, parseRadon, parseEslint, parseLizard];

test.prop([fc.string({ maxLength: 300 })])(
  "どんな文字列でも、例外を出さず、null か表を返す",
  (text) => {
    for (const parse of parsers) {
      const r = parse(text);
      expect(r === null || r.size > 0).toBe(true);
    }
  },
);

test.prop([
  fc.array(fc.tuple(fc.integer({ min: 1, max: 500 }), fc.nat(500)), {
    minLength: 1,
    maxLength: 20,
  }),
])("lcov の数字は、LH / LF の割合で、0 から 100 の範囲", (rows) => {
  const text = rows
    .map(
      ([found, hit], i) =>
        `SF:f${String(i)}.ts\nLF:${String(found)}\nLH:${String(Math.min(hit, found))}\nend_of_record\n`,
    )
    .join("");
  const r = parseLcov(text);
  expect(r?.size).toBe(rows.length);
  for (const v of r?.values() ?? []) {
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(100);
  }
});

test.prop([fc.array(fc.string({ maxLength: 8 }), { maxLength: 8 })])(
  "CSV の 1 行は、引用符で囲んで書けば、項目のとおりに戻る",
  (fields) => {
    const line = fields.map((f) => `"${f.replaceAll('"', '""')}"`).join(",");
    expect(splitCsvLine(line)).toEqual(fields.length === 0 ? [""] : fields);
  },
);

const segment = fc.stringMatching(/^[a-z]{1,4}$/);
const path = fc.array(segment, { minLength: 1, maxLength: 4 }).map((s) => `${s.join("/")}.py`);

test.prop([fc.uniqueArray(path, { minLength: 1, maxLength: 6 })])(
  "同じパスのレポートは、必ず、そのパスに結びつく",
  (paths) => {
    const values = new Map(paths.map((p, i) => [p, i]));
    const bound = bindReport(values, paths);
    for (const [i, p] of paths.entries()) expect(bound.get(p)).toBe(i);
  },
);

test.prop([path, fc.array(segment, { minLength: 1, maxLength: 3 })])(
  "絶対パスのレポートも、末尾が一致するファイルに結びつく",
  (p, root) => {
    const bound = bindReport(new Map([[`/${root.join("/")}/${p}`, 42]]), [p]);
    expect(bound.get(p)).toBe(42);
  },
);

test.prop([fc.string({ maxLength: 300 })])(
  "リントと重複コードの読み取りも、例外を出さず、null か表を返す",
  (text) => {
    for (const parse of [parseJscpd, parseRuffLint, parseEslintLint]) {
      const r = parse(text);
      expect(r === null || r.size >= 0).toBe(true);
    }
  },
);

test.prop([
  fc.array(fc.tuple(fc.string({ minLength: 1, maxLength: 8 }), fc.nat(5)), { maxLength: 8 }),
])("ruff の数は、指摘の数の合計と一致する", (rows) => {
  const text = JSON.stringify(
    rows.flatMap(([file, n]) => Array.from({ length: n }, () => ({ code: "E1", filename: file }))),
  );
  const r = parseRuffLint(text);
  const total = [...(r ?? new Map<string, number>()).values()].reduce((a, b) => a + b, 0);
  expect(total).toBe(rows.reduce((a, [, n]) => a + n, 0));
});
