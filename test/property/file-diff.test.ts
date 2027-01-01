import { test } from "@fast-check/vitest";
import * as fc from "fast-check";
import { expect } from "vitest";
import { isSafePath, parseUnifiedDiff, toHunks } from "../../src/core/file-diff";

const text = fc.string({ maxLength: 12 }).filter((s) => !s.includes("\n"));
const ops = fc.array(
  fc.record({
    kind: fc.constantFrom("context" as const, "added" as const, "removed" as const),
    text,
  }),
  { minLength: 1, maxLength: 60 },
);
const MARK = { context: " ", added: "+", removed: "-" } as const;
const render = (list: { kind: keyof typeof MARK; text: string }[]): string =>
  `@@ -1 +1 @@\n${list.map((o) => `${MARK[o.kind]}${o.text}\n`).join("")}`;

test.prop([ops])("解析は、種類と文字を変えず、行番号を 1 ずつ増やす", (list) => {
  const parsed = parseUnifiedDiff(render(list));
  expect(parsed.map((l) => [l.kind, l.text])).toEqual(list.map((o) => [o.kind, o.text]));
  let oldNo = 1;
  let newNo = 1;
  for (const l of parsed) {
    expect(l.oldNo).toBe(l.kind === "added" ? null : oldNo);
    expect(l.newNo).toBe(l.kind === "removed" ? null : newNo);
    if (l.kind !== "added") oldNo += 1;
    if (l.kind !== "removed") newNo += 1;
  }
});

test.prop([ops])("diff は、変更のある行をすべて含み、順序を守り、file は全行を含む", (list) => {
  const parsed = parseUnifiedDiff(render(list));
  const diff = toHunks(parsed, "diff").hunks.flatMap((h) => h.lines);
  expect(diff.filter((l) => l.kind !== "context")).toEqual(
    parsed.filter((l) => l.kind !== "context"),
  );
  const positions = diff.map((l) => parsed.indexOf(l));
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  expect(toHunks(parsed, "file").hunks.flatMap((h) => h.lines)).toEqual(parsed);
});

const segment = fc
  .string({ minLength: 1, maxLength: 6 })
  .filter((s) => !s.includes("/") && !s.includes("\0") && s !== "." && s !== "..");

test.prop([fc.array(segment, { minLength: 1, maxLength: 5 })])(
  "きれいな区切りのパスは、通る",
  (segments) => {
    expect(isSafePath(segments.join("/"))).toBe(true);
  },
);
test.prop([
  fc.array(segment, { maxLength: 3 }),
  fc.constantFrom("..", ".", ""),
  fc.array(segment, { maxLength: 3 }),
])("どこかに .. や . や空の区切りがあるパスは、断る", (before, bad, after) => {
  expect(isSafePath([...before, bad, ...after].join("/"))).toBe(false);
});
test.prop([fc.string()])("絶対パスと、NUL を含むパスは、断る", (s) => {
  expect(isSafePath(`/${s}`)).toBe(false);
  expect(isSafePath(`${s}\0`)).toBe(false);
});
