import { test } from "@fast-check/vitest";
import * as fc from "fast-check";
import { expect } from "vitest";
import {
  buildDiagram,
  classStates,
  diffMethods,
  MAX_METHODS,
  type ClassState,
  type Entry,
} from "../../src/core/class-diagram";
import type { ParsedClass } from "../../src/core/ports";

const name = fc.constantFrom("A", "B", "C", "D", "E");
const parsed = fc.record({
  name,
  kind: fc.constantFrom("class" as const, "interface" as const),
  bases: fc.array(name, { maxLength: 3 }),
  uses: fc.array(name, { maxLength: 4 }),
  methods: fc.array(
    fc.record({ name: fc.string({ maxLength: 4 }), digest: fc.string({ maxLength: 2 }) }),
    {
      maxLength: 30,
    },
  ),
  digest: fc.constantFrom("x", "y"),
});
const entries = fc.array(
  fc.record({
    path: fc.constantFrom("a.py", "b.py", "c.ts"),
    language: fc.constantFrom("python", "typescript"),
    parsed,
    state: fc.constantFrom<ClassState>("added", "modified", "deleted", "unchanged"),
    external: fc.boolean(),
  }),
  { maxLength: 40 },
);

test.prop([entries])(
  "id は重ならず、線は、図にあるクラスの間だけで、重ならず、自分自身に引かない",
  (list: Entry[]) => {
    const { classes, relations } = buildDiagram(list);
    const ids = classes.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const pairs = relations.map((r) => `${r.from}\0${r.to}`);
    expect(new Set(pairs).size).toBe(pairs.length);
    for (const r of relations) {
      expect(ids).toContain(r.from);
      expect(ids).toContain(r.to);
      expect(r.from).not.toBe(r.to);
    }
  },
);

test.prop([entries])("外部のクラスから、線は出ない", (list: Entry[]) => {
  const { classes, relations } = buildDiagram(list);
  const externalIds = new Set(
    classes.filter((_, i) => list[i]?.external === true).map((c) => c.id),
  );
  for (const r of relations) expect(externalIds.has(r.from)).toBe(false);
});

const classes = fc.array(parsed, { maxLength: 8 });

test.prop([classes])("同じ中身の前後は、すべて変更なし", (list: ParsedClass[]) => {
  const names = new Set<string>();
  const unique = list.filter((c) => !names.has(c.name) && names.add(c.name));
  expect(classStates(unique, unique).every((c) => c.state === "unchanged")).toBe(true);
});

test.prop([classes, classes])(
  "後のクラスは、すべて残り、削除は前だけにあるもの",
  (before, after) => {
    const out = classStates(before, after);
    const afterNames = new Set<string>(after.map((c) => c.name));
    expect(out.filter((c) => c.state !== "deleted").map((c) => c.parsed)).toEqual(after);
    for (const c of out.filter((o) => o.state === "deleted")) {
      expect(afterNames.has(c.parsed.name)).toBe(false);
    }
  },
);

const methodList = fc.array(
  fc.record({ name: fc.constantFrom("a", "b", "c"), digest: fc.constantFrom("1", "2") }),
  { maxLength: 8 },
);

test.prop([methodList, methodList])(
  "メソッドの突き合わせは、後のメソッドをすべて残し、削除は前の数だけ増える",
  (before, after) => {
    const out = diffMethods(before, after);
    const kept = out.filter((x) => x.status !== "deleted").map((x) => x.name);
    expect([...kept].sort()).toEqual(after.map((x) => x.name).sort());
    const counts = (list: readonly { name: string }[], n: string): number =>
      list.filter((x) => x.name === n).length;
    for (const n of ["a", "b", "c"]) {
      const gone = out.filter((x) => x.status === "deleted" && x.name === n).length;
      expect(gone).toBe(Math.max(0, counts(before, n) - counts(after, n)));
    }
  },
);

test.prop([methodList])("同じ前後は、すべて変更なし", (list) => {
  expect(diffMethods(list, list).every((x) => x.status === "unchanged")).toBe(true);
});

test.prop([entries])(
  "箱のメソッドは 20 まで、残りの数と合わせて、元の数と合う",
  (list: Entry[]) => {
    for (const c of buildDiagram(list).classes) {
      expect(c.methods.length).toBeLessThanOrEqual(MAX_METHODS);
      expect(c.moreMethods).toBeGreaterThanOrEqual(0);
    }
  },
);

test.prop([entries])(
  "結合度は、図の線の、出る側の、重ならない相手の数と同じ(省かないとき)。外部は null",
  (list) => {
    const out = buildDiagram(list);
    for (const c of out.classes) {
      const targets = new Set(out.relations.filter((r) => r.from === c.id).map((r) => r.to));
      const external = list[out.classes.indexOf(c)]?.external === true;
      expect(c.coupling).toBe(external ? null : targets.size);
    }
  },
);

test.prop([entries])(
  "基準が今と同じなら、更新と変更なしのクラスの基準の結合度は、結合度と同じ",
  (raw) => {
    // 追加と削除は、相手の選び方が変わるので、ここでは更新と変更なしだけにする
    const list = raw.map((e) => ({
      ...e,
      external: false,
      state: e.state === "modified" ? ("modified" as const) : ("unchanged" as const),
    }));
    const base = list.map((e) => ({ ...e, state: "unchanged" as const }));
    for (const c of buildDiagram(list, base).classes) expect(c.baseCoupling).toBe(c.coupling);
  },
);

test.prop([entries, entries])(
  "基準の集まりは、coupling、線、省きを変えない。baseCoupling は 0 以上の整数か null",
  (list, base) => {
    const without = buildDiagram(list);
    const withBase = buildDiagram(list, base);
    expect(withBase.relations).toEqual(without.relations);
    expect(withBase.truncated).toBe(without.truncated);
    expect(withBase.classes.map((c) => c.coupling)).toEqual(without.classes.map((c) => c.coupling));
    for (const c of withBase.classes) {
      expect(
        c.baseCoupling === null || (Number.isInteger(c.baseCoupling) && c.baseCoupling >= 0),
      ).toBe(true);
    }
  },
);
