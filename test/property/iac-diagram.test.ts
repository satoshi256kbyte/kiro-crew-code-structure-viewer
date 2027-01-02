import { test } from "@fast-check/vitest";
import * as fc from "fast-check";
import { expect } from "vitest";
import { buildIacDiagram, flattenConfig } from "../../src/core/iac-diagram";
import type { IacResource, IacValue } from "../../src/core/iac-model";
import { dirOf, isTerraformPath, isTerraformSecretPath } from "../../src/core/iac-paths";

const value = fc.letrec<{ v: IacValue }>((tie) => ({
  v: fc.oneof(
    { depthSize: "small" },
    fc.string(),
    fc.integer(),
    fc.boolean(),
    fc.constant(null),
    fc.array(tie("v"), { maxLength: 3 }),
    fc.dictionary(fc.string({ minLength: 1, maxLength: 5 }), tie("v"), { maxKeys: 3 }),
  ),
})).v;
const config = fc.dictionary(fc.string({ minLength: 1, maxLength: 6 }), value, { maxKeys: 5 });

const resource = (id: string, cfg: { [k: string]: IacValue }, type = "aws_a"): IacResource => ({
  id: `d/${id}`,
  type,
  name: id,
  kind: "resource",
  dir: "d",
  path: "d/a.tf",
  source: null,
  count: null,
  notes: [],
  config: cfg,
  refs: [],
});

test.prop([config])("設定を平らにする: 2 回やっても同じ。名前は重ならない", (cfg) => {
  const a = flattenConfig(cfg);
  expect(flattenConfig(cfg)).toEqual(a);
  const names = a.map((e) => e.name);
  expect(new Set(names).size).toBe(names.length);
});

test.prop([config])("同じ設定は、更新にならない。違う設定は、更新になる", (cfg) => {
  const same = buildIacDiagram([resource("x", cfg)], [resource("x", cfg)], new Set());
  expect(same.resources[0]?.status ?? "unchanged").toBe("unchanged");
  const other = buildIacDiagram(
    [resource("x", cfg)],
    [resource("x", { ...cfg, extra: 1 })],
    new Set(),
  );
  expect(other.resources[0]?.status).toBe("modified");
});

const rule = fc.record({
  from_port: fc.integer({ min: 0, max: 65535 }),
  protocol: fc.constantFrom("tcp", "udp"),
  cidr_blocks: fc.constantFrom<string[]>(["0.0.0.0/0"], ["10.0.0.0/8"], ["::/0"]),
});
const group = (rules: readonly { from_port: number; protocol: string; cidr_blocks: string[] }[]) =>
  resource(
    "sg",
    { ingress: rules.map((r) => ({ ...r, to_port: r.from_port })) },
    "aws_security_group",
  );

test.prop([fc.array(rule, { maxLength: 4 }), fc.array(rule, { maxLength: 4 })])(
  "広がったと狭まったは、前後を入れ替えると、入れ替わる",
  (before, after) => {
    const direction = (a: typeof before, b: typeof after): string | undefined =>
      buildIacDiagram([group(a)], [group(b)], new Set()).resources[0]?.marks[0]?.direction;
    const forward = direction(before, after);
    const backward = direction(after, before);
    expect(forward === undefined).toBe(backward === undefined);
    if (forward === "widened") expect(backward).toBe("narrowed");
    if (forward === "narrowed") expect(backward).toBe("widened");
  },
);

test.prop([fc.array(rule, { maxLength: 4 }), rule])(
  "全世界から開く決めを足すと、広がる。10.0.0.0/8 に限る決めを足しても、印は付かない",
  (before, added) => {
    const world = { ...added, cidr_blocks: ["0.0.0.0/0"] };
    const closed = { ...added, cidr_blocks: ["10.0.0.0/8"] };
    const mark = (after: typeof before): string | undefined =>
      buildIacDiagram([group(before)], [group(after)], new Set()).resources[0]?.marks[0]?.direction;
    const had = before.some(
      (r) =>
        r.from_port === world.from_port &&
        r.protocol === world.protocol &&
        r.cidr_blocks.includes("0.0.0.0/0"),
    );
    if (!had) expect(mark([...before, world])).toBe("widened");
    expect(mark([...before, closed])).toBeUndefined();
  },
);

test.prop([fc.string()])("Terraform のファイルと、秘密のファイルは、重ならない", (name) => {
  for (const path of [name, `${name}.tf`, `${name}.tfvars`, `${name}.tf.json`, `${name}.tfstate`]) {
    expect(isTerraformPath(path) && isTerraformSecretPath(path)).toBe(false);
  }
});

test.prop([
  fc.array(fc.stringMatching(/^[a-z]{1,4}$/), { maxLength: 4 }),
  fc.stringMatching(/^[a-z]{1,4}$/),
])("フォルダーのパス: ファイル名を除いた部分", (dirs, file) => {
  const dir = dirs.join("/");
  expect(dirOf(dir === "" ? file : `${dir}/${file}`)).toBe(dir);
});
