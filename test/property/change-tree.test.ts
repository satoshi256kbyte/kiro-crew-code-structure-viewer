import { test } from "@fast-check/vitest";
import * as fc from "fast-check";
import { expect } from "vitest";
import {
  buildChangeTree,
  parseNameStatus,
  parseNumstat,
  type RawChange,
  type TreeNode,
} from "../../src/core/change-tree";

const segment = fc
  .string({ minLength: 1, maxLength: 6 })
  .filter((s) => !s.includes("/") && !s.includes("\0") && s !== "." && s !== "..");
const path = fc.array(segment, { minLength: 1, maxLength: 4 }).map((s) => s.join("/"));
const counts = fc.option(fc.nat({ max: 1000 }), { nil: null });
const change = fc.record({
  path,
  status: fc.constantFrom("added" as const, "modified" as const, "deleted" as const),
  additions: counts,
  deletions: counts,
});
// 同じパスが、ファイルとディレクトリの両方にならない入力だけを使う
const changes = fc
  .uniqueArray(change, { selector: (c) => c.path, maxLength: 20 })
  .filter((list) => {
    const paths = new Set(list.map((c) => c.path));
    return !list.some((c) => [...paths].some((p) => p.startsWith(`${c.path}/`)));
  });

function files(nodes: readonly TreeNode[]): TreeNode[] {
  return nodes.flatMap((n) => (n.kind === "dir" ? files(n.children) : [n]));
}

test.prop([changes])("どのファイルも、ツリーに 1 回だけ出る", (list: RawChange[]) => {
  const tree = buildChangeTree(list);
  expect(
    files(tree.nodes)
      .map((n) => n.path)
      .sort(),
  ).toEqual(list.map((c) => c.path).sort());
  expect(tree.totals.files).toBe(list.length);
});

test.prop([changes])(
  "ディレクトリの行数は、子の行数の合計。全体は、ルートの合計",
  (list: RawChange[]) => {
    const tree = buildChangeTree(list);
    const sum = (nodes: readonly TreeNode[]): { a: number; d: number } => {
      let a = 0;
      let d = 0;
      for (const n of nodes) {
        if (n.kind === "dir") {
          const inner = sum(n.children);
          expect(n.lines).toEqual({ additions: inner.a, deletions: inner.d });
        }
        a += n.lines?.additions ?? 0;
        d += n.lines?.deletions ?? 0;
      }
      return { a, d };
    };
    const root = sum(tree.nodes);
    expect(tree.totals.additions).toBe(root.a);
    expect(tree.totals.deletions).toBe(root.d);
  },
);

test.prop([changes])("同じ階層では、ディレクトリが先で、名前の順", (list: RawChange[]) => {
  const check = (nodes: readonly TreeNode[]): void => {
    const keys = nodes.map((n) => `${n.kind === "dir" ? "0" : "1"}${n.name}`);
    const sorted = [...nodes]
      .sort((x, y) => {
        if (x.kind !== y.kind) return x.kind === "dir" ? -1 : 1;
        return x.name < y.name ? -1 : x.name > y.name ? 1 : 0;
      })
      .map((n) => `${n.kind === "dir" ? "0" : "1"}${n.name}`);
    expect(keys).toEqual(sorted);
    for (const n of nodes) if (n.kind === "dir") check(n.children);
  };
  check(buildChangeTree(list).nodes);
});

const safePath = fc.string({ minLength: 1 }).filter((s) => !s.includes("\0"));

test.prop([fc.array(fc.record({ status: fc.constantFrom("A", "M", "D"), path: safePath }))])(
  "name-status は、書き出して読み戻すと、元に戻る",
  (items) => {
    const raw = items.map((i) => `${i.status}\0${i.path}\0`).join("");
    const parsed = parseNameStatus(raw);
    expect(parsed.map((p) => p.path)).toEqual(items.map((i) => i.path));
  },
);

test.prop([fc.array(fc.record({ a: fc.nat(), d: fc.nat(), path: safePath }))])(
  "numstat は、書き出して読み戻すと、元に戻る(タブを含むパスも)",
  (items) => {
    const raw = items.map((i) => `${String(i.a)}\t${String(i.d)}\t${i.path}\0`).join("");
    expect(parseNumstat(raw)).toEqual(
      items.map((i) => ({ path: i.path, additions: i.a, deletions: i.d })),
    );
  },
);
