import { describe, expect, it } from "vitest";
import {
  buildIacDiagram,
  flattenConfig,
  MAX_CHANGES,
  MAX_RESOURCES,
} from "../../src/core/iac-diagram";
import { HclRef, HclUnresolved, type IacResource, type IacValue } from "../../src/core/iac-model";

function res(
  address: string,
  config: { [key: string]: IacValue } = {},
  over: Partial<IacResource> = {},
): IacResource {
  const [type = "", name = ""] = address.split(".");
  return {
    id: `infra/${address}`,
    type,
    name,
    kind: "resource",
    dir: "infra",
    path: "infra/main.tf",
    source: null,
    count: null,
    notes: [],
    config,
    refs: [],
    ...over,
  };
}
const CHANGED = new Set(["infra/main.tf"]);
const build = (
  before: IacResource[],
  after: IacResource[],
  changed: ReadonlySet<string> = CHANGED,
) => buildIacDiagram(before, after, changed);
const byId = (d: ReturnType<typeof build>, id: string) => d.resources.find((r) => r.id === id);

describe("設定を平らにする", () => {
  const flat = (config: { [key: string]: IacValue }) =>
    flattenConfig(config).map((e) => [e.name, e.text, e.literal]);

  it("値を、名前つきの文字にする。入れ子は . と [i]", () => {
    expect(
      flat({
        a: "x",
        n: 1,
        b: false,
        z: null,
        o: { p: "q", r: { s: 2 } },
        l: ["a", 1, null, true],
        blocks: [{ from: 22 }, { from: 80, cidr: ["0.0.0.0/0"] }],
        empty: {},
        none: [],
        ref: new HclRef("aws_vpc.main.id"),
        un: new HclUnresolved("var.x", []),
        mixed: ["a", new HclRef("aws_vpc.main.id"), new HclUnresolved("f()", [])],
      }),
    ).toEqual([
      ["a", "x", true],
      ["n", "1", true],
      ["b", "false", true],
      ["z", "null", true],
      ["o.p", "q", true],
      ["o.r.s", "2", true],
      ["l", '["a",1,null,true]', true],
      ["blocks[0].from", "22", true],
      ["blocks[1].from", "80", true],
      ["blocks[1].cidr", '["0.0.0.0/0"]', true],
      ["empty", "{}", true],
      ["none", "[]", true],
      ["ref", "aws_vpc.main.id", false],
      ["un", "(未解決) var.x", false],
      ["mixed", '["a","aws_vpc.main.id","(未解決) f()"]', false],
    ]);
  });
});

describe("状態", () => {
  it("追加、更新、削除、変更なしを、id と設定の違いで決める", () => {
    const d = build(
      [res("aws_a.same", { x: 1 }), res("aws_a.mod", { x: 1 }), res("aws_a.gone", { x: 1 })],
      [res("aws_a.same", { x: 1 }), res("aws_a.mod", { x: 2 }), res("aws_a.new", { x: 1 })],
    );
    expect(d.resources.map((r) => [r.id, r.status])).toEqual([
      ["infra/aws_a.mod", "modified"],
      ["infra/aws_a.new", "added"],
      ["infra/aws_a.gone", "deleted"],
      ["infra/aws_a.same", "unchanged"],
    ]);
  });

  it("順序、空白、コメントだけの違いは、更新にならない(設定が同じ)", () => {
    const d = build(
      [res("aws_a.x", { a: 1, b: [2, 3] })],
      [res("aws_a.x", { a: 1, b: [2, 3] }, { path: "infra/main.tf" })],
    );
    expect(d.resources[0]?.status).toBe("unchanged");
  });

  it("一覧の長さと、名前と値の、どれが違っても、更新", () => {
    const status = (a: { [k: string]: IacValue }, b: { [k: string]: IacValue }) =>
      build([res("aws_a.x", a)], [res("aws_a.x", b)]).resources[0]?.status;
    expect(status({ a: 1 }, { a: 1, b: 2 })).toBe("modified");
    expect(status({ a: 1, b: 2 }, { a: 1 })).toBe("modified");
    expect(status({ a: 1 }, { b: 1 })).toBe("modified");
    expect(status({ a: 1 }, { a: 2 })).toBe("modified");
  });

  it("削除は、前の値から読み、メモや数は、前のものを持つ", () => {
    const d = build(
      [res("aws_a.gone", { x: 1 }, { count: 3, notes: ["dynamic"], path: "infra/old.tf" })],
      [],
    );
    expect(d.resources[0]).toMatchObject({
      status: "deleted",
      count: 3,
      notes: ["dynamic"],
      path: "infra/old.tf",
    });
  });
});

describe("変更の中身", () => {
  it("更新は、違う名前だけ。前後の値を持つ", () => {
    const d = build(
      [res("aws_a.x", { a: 1, same: "s", gone: "g" })],
      [res("aws_a.x", { a: 2, same: "s", fresh: "f" })],
    );
    expect(d.resources[0]?.changes).toEqual([
      { name: "a", before: "1", after: "2", hidden: false },
      { name: "fresh", before: null, after: "f", hidden: false },
      { name: "gone", before: "g", after: null, hidden: false },
    ]);
    expect(d.resources[0]?.moreChanges).toBe(0);
  });

  it("追加は、後の値だけ。削除は、前の値だけ。変更なしは、空", () => {
    const d = build(
      [res("aws_a.gone", { g: 1 }), res("aws_a.same", { s: 1 })],
      [res("aws_a.new", { n: 1 }), res("aws_a.same", { s: 1 })],
    );
    expect(byId(d, "infra/aws_a.new")?.changes).toEqual([
      { name: "n", before: null, after: "1", hidden: false },
    ]);
    expect(byId(d, "infra/aws_a.gone")?.changes).toEqual([
      { name: "g", before: "1", after: null, hidden: false },
    ]);
    expect(byId(d, "infra/aws_a.same")?.changes).toEqual([]);
    expect(byId(d, "infra/aws_a.same")?.moreChanges).toBe(0);
  });

  it("秘密らしい名前の、文字や数の値は、伏せる。参照や未解決は、伏せない", () => {
    const d = build(
      [
        res("aws_a.x", {
          password: "p1",
          token: "t",
          db_secret: new HclRef("aws_s.x.id"),
          other: 1,
          api_key: "k1",
        }),
      ],
      [
        res("aws_a.x", {
          password: "p2",
          token: "t",
          db_secret: new HclRef("aws_s.y.id"),
          other: 2,
          api_key: "k2",
          access_key: new HclUnresolved("var.k", []),
        }),
      ],
    );
    expect(d.resources[0]?.changes).toEqual([
      { name: "password", before: null, after: null, hidden: true },
      { name: "db_secret", before: "aws_s.x.id", after: "aws_s.y.id", hidden: false },
      { name: "other", before: "1", after: "2", hidden: false },
      { name: "api_key", before: null, after: null, hidden: true },
      { name: "access_key", before: null, after: "(未解決) var.k", hidden: false },
    ]);
  });

  it("名前に key だけを含むものは、伏せない", () => {
    const d = build([], [res("aws_a.x", { kms_key_id: "abc", key_name: "k" })]);
    expect(d.resources[0]?.changes.every((c) => !c.hidden)).toBe(true);
  });

  it("50 までを出し、残りの数を返す", () => {
    const many = (n: number): { [k: string]: IacValue } =>
      Object.fromEntries(
        Array.from({ length: 60 }, (_, i) => [`k${String(i).padStart(2, "0")}`, n]),
      );
    const d = build([res("aws_a.x", many(1))], [res("aws_a.x", many(2))]);
    expect(d.resources[0]?.changes).toHaveLength(MAX_CHANGES);
    expect(d.resources[0]?.moreChanges).toBe(60 - MAX_CHANGES);
  });
});

describe("権限と通信経路の印", () => {
  const policy = (action: string[], resource = "arn:x"): { [k: string]: IacValue } => ({
    policy: { Statement: [{ Effect: "Allow", Action: action, Resource: resource }] },
  });

  it("広がった: 赤。理由は、増えた決めごと", () => {
    const d = build(
      [res("aws_iam_policy.p", policy(["s3:GetObject"]))],
      [res("aws_iam_policy.p", policy(["s3:GetObject", "s3:*"], "*"))],
    );
    expect(d.resources[0]?.marks).toEqual([
      {
        category: "permission",
        direction: "widened",
        tone: "red",
        reasons: [
          "s3 のすべての操作(s3:*)を許す決めが増えた",
          "すべてのリソース(*)を対象にする決めが増えた",
        ],
      },
    ]);
    expect(d.summary).toEqual({ permissionWidened: 1, networkWidened: 0 });
  });

  it("狭まった: 危険が残れば黄、なくなれば緑。理由は、減った決めごと", () => {
    const narrowed = build(
      [res("aws_iam_policy.p", policy(["*"], "*"))],
      [res("aws_iam_policy.p", policy(["s3:*"], "*"))],
    );
    expect(narrowed.resources[0]?.marks).toEqual([
      {
        category: "permission",
        direction: "narrowed",
        tone: "yellow",
        reasons: ["すべての操作(*)を許す決めが減った"],
      },
    ]);
    const closed = build(
      [res("aws_iam_policy.p", policy(["*"]))],
      [res("aws_iam_policy.p", policy(["s3:GetObject"]))],
    );
    expect(closed.resources[0]?.marks[0]).toMatchObject({ direction: "narrowed", tone: "green" });
    expect(closed.summary).toEqual({ permissionWidened: 0, networkWidened: 0 });
  });

  it("合計が同じなら、印を付けない", () => {
    const d = build(
      [res("aws_iam_policy.p", policy(["s3:*"]))],
      [res("aws_iam_policy.p", policy(["ec2:*"]))],
    );
    expect(d.resources[0]?.status).toBe("modified");
    expect(d.resources[0]?.marks).toEqual([]);
  });

  it("追加したリソースに、最初から危険な決めがあるときは、広がった", () => {
    const d = build([], [res("aws_db_instance.db", { publicly_accessible: true })]);
    expect(d.resources[0]?.marks).toMatchObject([
      { category: "network", direction: "widened", tone: "red" },
    ]);
    expect(d.summary.networkWidened).toBe(1);
  });

  it("削除したリソースの危険な決めがなくなるときは、閉じた(緑)", () => {
    const d = build([res("aws_db_instance.db", { publicly_accessible: true })], []);
    expect(d.resources[0]?.marks).toMatchObject([
      { category: "network", direction: "narrowed", tone: "green" },
    ]);
  });

  it("公開の遮断は、消すと広がり、追加して閉じると狭まる", () => {
    const closed = {
      block_public_acls: true,
      block_public_policy: true,
      ignore_public_acls: true,
      restrict_public_buckets: true,
    };
    const removed = build([res("aws_s3_bucket_public_access_block.b", closed)], []);
    expect(removed.resources[0]?.marks).toMatchObject([
      { category: "permission", direction: "widened", tone: "red" },
    ]);
    expect(removed.resources[0]?.marks[0]?.reasons).toHaveLength(4);
    const added = build([], [res("aws_s3_bucket_public_access_block.b", closed)]);
    expect(added.resources[0]?.marks).toMatchObject([{ direction: "narrowed", tone: "green" }]);
  });

  it("権限と通信経路は、別々に数える。1 つのリソースに、両方の印が付きうる", () => {
    const d = build(
      [],
      [
        res("aws_security_group.x", {
          ingress: [{ from_port: 22, to_port: 22, protocol: "tcp", cidr_blocks: ["0.0.0.0/0"] }],
        }),
        res("aws_s3_bucket.b", { acl: "public-read" }),
      ],
    );
    expect(d.summary).toEqual({ permissionWidened: 1, networkWidened: 1 });
  });

  it("理由は、5 までにする", () => {
    const cidrs = Array.from({ length: 8 }, (_, i) => ({
      from_port: 1000 + i,
      to_port: 1000 + i,
      protocol: "tcp",
      cidr_blocks: ["0.0.0.0/0"],
    }));
    const d = build(
      [res("aws_security_group.x", {})],
      [res("aws_security_group.x", { ingress: cidrs })],
    );
    expect(d.resources[0]?.marks[0]?.reasons).toHaveLength(5);
  });

  it("変更のないリソースには、印を付けない", () => {
    const risky = { publicly_accessible: true };
    const d = build([res("aws_db_instance.db", risky)], [res("aws_db_instance.db", risky)]);
    expect(d.resources[0]).toMatchObject({ status: "unchanged", marks: [] });
    expect(d.summary).toEqual({ permissionWidened: 0, networkWidened: 0 });
  });
});

describe("出すリソースと線", () => {
  const file = (path: string): Partial<IacResource> => ({ path });

  it("変更したファイルの中の、変わっていないリソースは、灰色で出す", () => {
    const same = res("aws_a.same", {}, file("infra/main.tf"));
    const d = build([same], [same]);
    expect(d.resources.map((r) => r.status)).toEqual(["unchanged"]);
  });

  it("変更のないファイルのリソースは、変更したものが指すものだけ(1 段)", () => {
    const kms = res("aws_kms_key.k", {}, { ...file("infra/extra.tf"), refs: ["infra/aws_sns.s"] });
    const sns = res("aws_sns.s", {}, file("infra/extra.tf"));
    const unrelated = res("aws_sns.u", {}, file("infra/extra.tf"));
    const before = [res("aws_a.x", { v: 1 }, { refs: ["infra/aws_kms_key.k"] })];
    const after = [
      res("aws_a.x", { v: 2 }, { refs: ["infra/aws_kms_key.k"] }),
      kms,
      sns,
      unrelated,
    ];
    const d = build([...before, kms, sns, unrelated], after);
    expect(d.resources.map((r) => r.id)).toEqual(["infra/aws_a.x", "infra/aws_kms_key.k"]);
    // 変更のないファイルのリソースから出る線は、たどらない
    expect(d.edges).toEqual([{ from: "infra/aws_a.x", to: "infra/aws_kms_key.k" }]);
  });

  it("削除したリソースが指す先も、出す。線は、削除した側から引く", () => {
    const vpc = res("aws_vpc.main", {}, file("infra/net.tf"));
    const gone = res("aws_a.gone", {}, { refs: ["infra/aws_vpc.main"] });
    const d = build([gone, vpc], [vpc]);
    expect(d.resources.map((r) => r.id)).toEqual(["infra/aws_a.gone", "infra/aws_vpc.main"]);
    expect(d.edges).toEqual([{ from: "infra/aws_a.gone", to: "infra/aws_vpc.main" }]);
  });

  it("自分自身への線と、図にないリソースへの線は、引かない。同じ組は 1 つ", () => {
    const d = build(
      [],
      [
        res("aws_a.x", {}, { refs: ["infra/aws_a.x", "infra/aws_nothing.n", "infra/aws_a.y"] }),
        res("aws_a.y", {}),
      ],
    );
    expect(d.edges).toEqual([{ from: "infra/aws_a.x", to: "infra/aws_a.y" }]);
  });

  it("変更のないファイルの灰色のリソースから、変更したリソースへの線は、引く(同じファイルの中)", () => {
    const same = res("aws_a.same", {}, { refs: ["infra/aws_a.new"] });
    const d = build([same], [same, res("aws_a.new", {})]);
    expect(d.edges).toEqual([{ from: "infra/aws_a.same", to: "infra/aws_a.new" }]);
  });

  it("200 を超えたら、変更したものを先に残して、省く", () => {
    const after = Array.from({ length: MAX_RESOURCES + 5 }, (_, i) =>
      res(`aws_a.n${String(i).padStart(3, "0")}`, { i }),
    );
    const grey = res("aws_g.grey", {}, file("infra/main.tf"));
    const d = build([grey], [grey, ...after]);
    expect(d.resources).toHaveLength(MAX_RESOURCES);
    expect(d.truncated).toBe(true);
    expect(d.resources.every((r) => r.status === "added")).toBe(true);
    expect(build([], after.slice(0, MAX_RESOURCES)).truncated).toBe(false);
  });

  it("メモがあるリソースの数を数える。モジュールの source と count も持つ", () => {
    const d = build(
      [],
      [
        res("aws_a.x", {}, { notes: ["dynamic", "unresolved"], count: 2 }),
        res(
          "module.net",
          { source: "./net" },
          { kind: "module", type: "module", name: "net", source: "./net" },
        ),
      ],
    );
    expect(d.unresolvedResources).toBe(1);
    expect(byId(d, "infra/aws_a.x")).toMatchObject({ count: 2, notes: ["dynamic", "unresolved"] });
    expect(byId(d, "infra/module.net")).toMatchObject({ kind: "module", source: "./net" });
  });
});
