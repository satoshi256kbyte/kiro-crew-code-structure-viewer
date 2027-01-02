import { describe, expect, it } from "vitest";
import { HclRef, HclUnresolved, type IacValue } from "../../src/core/iac-model";
import { grantsOf, scoreOf } from "../../src/core/iac-rules";

type Config = { [key: string]: IacValue };
const keys = (type: string, config: Config | null): string[] =>
  grantsOf(type, config)
    .map((g) => g.key)
    .sort();
const policy = (statement: Config | Config[]): Config => ({
  policy: { Version: "2012-10-17", Statement: statement },
});

describe("権限: IAM の決め", () => {
  it("Allow の、* と、サービスの *、Resource の * を数える", () => {
    const grants = grantsOf(
      "aws_iam_policy",
      policy({ Effect: "Allow", Action: ["*", "s3:*", "s3:Get*", "ec2:DescribeX"], Resource: "*" }),
    );
    expect(grants.map((g) => [g.key, g.level, g.category])).toEqual([
      ["action:*", 3, "permission"],
      ["action:s3:*", 2, "permission"],
      ["resource:*", 1, "permission"],
    ]);
    expect(grants[0]?.label).toBe("すべての操作(*)を許す決め");
    expect(grants[1]?.label).toBe("s3 のすべての操作(s3:*)を許す決め");
    expect(grants[2]?.label).toBe("すべてのリソース(*)を対象にする決め");
    expect(scoreOf(grants)).toBe(6);
  });

  it("Deny は数えない。Effect がないときは数える。大文字小文字は問わない", () => {
    expect(keys("aws_iam_policy", policy({ Effect: "Deny", Action: "*", Resource: "*" }))).toEqual(
      [],
    );
    expect(keys("aws_iam_policy", policy({ Action: "*" }))).toEqual(["action:*"]);
    expect(keys("aws_iam_policy", policy({ Effect: "ALLOW", Action: "*" }))).toEqual(["action:*"]);
    expect(keys("aws_iam_policy", policy({ effect: "Allow", Action: "*" }))).toEqual(["action:*"]);
  });

  it("Statement が 1 つの対応でも、一覧でも、小文字の statement でも読む", () => {
    const one = { Effect: "Allow", Action: "*" };
    expect(keys("aws_iam_policy", policy(one))).toEqual(["action:*"]);
    expect(keys("aws_iam_policy", policy([one, { Effect: "Allow", Resource: ["*"] }]))).toEqual([
      "action:*",
      "resource:*",
    ]);
    expect(keys("aws_iam_policy", { policy: { statement: one } })).toEqual(["action:*"]);
  });

  it("文字の JSON でも読む。読めない文字や、対応でないものは、決めごとなし", () => {
    const text = JSON.stringify({ Statement: [{ Effect: "Allow", Action: "*" }] });
    expect(keys("aws_iam_policy", { policy: text })).toEqual(["action:*"]);
    expect(keys("aws_iam_policy", { policy: "{" })).toEqual([]);
    expect(keys("aws_iam_policy", { policy: "[]" })).toEqual([]);
    expect(keys("aws_iam_policy", { policy: new HclUnresolved("var.p", []) })).toEqual([]);
    expect(keys("aws_iam_policy", { policy: new HclRef("aws_x.y.z") })).toEqual([]);
    expect(keys("aws_iam_policy", {})).toEqual([]);
    expect(keys("aws_iam_policy", null)).toEqual([]);
  });

  it("未解決の値は、数えない", () => {
    const unresolved = new HclUnresolved("var.a", []);
    expect(
      keys(
        "aws_iam_policy",
        policy({ Effect: "Allow", Action: [unresolved, "s3:*"], Resource: unresolved }),
      ),
    ).toEqual(["action:s3:*"]);
  });

  it("Principal が * のときと、AWS が * のときは、だれでも", () => {
    expect(keys("aws_s3_bucket_policy", policy({ Effect: "Allow", Principal: "*" }))).toEqual([
      "principal:*",
    ]);
    expect(
      keys("aws_s3_bucket_policy", policy({ Effect: "Allow", Principal: { AWS: ["*"] } })),
    ).toEqual(["principal:*"]);
    expect(
      keys("aws_s3_bucket_policy", policy({ Effect: "Allow", Principal: { AWS: "*" } })),
    ).toEqual(["principal:*"]);
    expect(
      keys(
        "aws_s3_bucket_policy",
        policy({ Effect: "Allow", Principal: { AWS: "arn:aws:iam::1:root" } }),
      ),
    ).toEqual([]);
    expect(
      keys("aws_s3_bucket_policy", policy({ Effect: "Allow", Principal: { Service: "a" } })),
    ).toEqual([]);
    expect(
      grantsOf("aws_s3_bucket_policy", policy({ Effect: "Allow", Principal: "*" }))[0],
    ).toMatchObject({
      level: 3,
    });
  });

  it("引き受けの決め(aws_iam_role)は、assume_role_policy を読む。policy は読まない", () => {
    expect(
      keys("aws_iam_role", {
        assume_role_policy: { Statement: [{ Effect: "Allow", Principal: { AWS: "*" } }] },
      }),
    ).toEqual(["principal:*"]);
    expect(keys("aws_iam_role", policy({ Effect: "Allow", Action: "*" }))).toEqual([]);
  });

  it("同じ鍵は、1 つと数える", () => {
    const grants = grantsOf(
      "aws_iam_role_policy",
      policy([
        { Effect: "Allow", Action: "*" },
        { Effect: "Allow", Action: ["*", "*"] },
      ]),
    );
    expect(grants).toHaveLength(1);
  });

  it("管理者の付与", () => {
    for (const type of [
      "aws_iam_role_policy_attachment",
      "aws_iam_user_policy_attachment",
      "aws_iam_group_policy_attachment",
      "aws_iam_policy_attachment",
    ]) {
      expect(
        grantsOf(type, { policy_arn: "arn:aws:iam::aws:policy/AdministratorAccess" }),
      ).toMatchObject([{ key: "managed:admin", level: 3 }]);
    }
    expect(
      keys("aws_iam_role_policy_attachment", {
        policy_arn: "arn:aws:iam::aws:policy/ReadOnlyAccess",
      }),
    ).toEqual([]);
    expect(
      keys("aws_iam_role_policy_attachment", { policy_arn: new HclRef("aws_iam_policy.p.arn") }),
    ).toEqual([]);
  });
});

describe("権限: S3", () => {
  it("acl: public-read-write は大、public-read と authenticated-read は中", () => {
    expect(grantsOf("aws_s3_bucket_acl", { acl: "public-read-write" })).toMatchObject([
      { key: "s3-acl:public-read-write", level: 3 },
    ]);
    expect(grantsOf("aws_s3_bucket", { acl: "public-read" })).toMatchObject([
      { key: "s3-acl:public-read", level: 2 },
    ]);
    expect(grantsOf("aws_s3_bucket_acl", { acl: "authenticated-read" })).toMatchObject([
      { key: "s3-acl:authenticated-read", level: 2 },
    ]);
    expect(keys("aws_s3_bucket_acl", { acl: "private" })).toEqual([]);
    expect(keys("aws_s3_bucket_acl", {})).toEqual([]);
  });

  it("公開の遮断は、true でないものを数える。書かれていないものも数える。未解決は数えない", () => {
    expect(
      keys("aws_s3_bucket_public_access_block", {
        block_public_acls: true,
        block_public_policy: false,
        ignore_public_acls: true,
      }),
    ).toEqual(["s3-pab:block_public_policy", "s3-pab:restrict_public_buckets"]);
    expect(
      keys("aws_s3_bucket_public_access_block", {
        block_public_acls: true,
        block_public_policy: true,
        ignore_public_acls: true,
        restrict_public_buckets: new HclUnresolved("var.x", []),
      }),
    ).toEqual([]);
  });

  it("公開の遮断のリソースがない(null)ときは、4 つとも数える", () => {
    const grants = grantsOf("aws_s3_bucket_public_access_block", null);
    expect(grants).toHaveLength(4);
    expect(scoreOf(grants)).toBe(8);
    expect(grants[0]?.label).toBe("S3 の公開の遮断(block_public_acls)が、働いていない状態");
  });
});

describe("通信経路: 入ってくる通信", () => {
  const sg = (...ingress: Config[]): Config => ({ ingress });

  it("全世界から 22 は大。文字の数でも読む", () => {
    const grants = grantsOf(
      "aws_security_group",
      sg({ from_port: 22, to_port: 22, protocol: "tcp", cidr_blocks: ["0.0.0.0/0"] }),
    );
    expect(grants).toMatchObject([
      {
        key: "ingress:tcp:22-22:0.0.0.0/0",
        level: 3,
        category: "network",
        label: "全世界(0.0.0.0/0)から、tcp の 22 番のポートへ入れる決め",
      },
    ]);
    expect(
      grantsOf(
        "aws_security_group",
        sg({ from_port: "22", to_port: "22", protocol: "tcp", cidr_blocks: ["::/0"] }),
      ),
    ).toMatchObject([{ key: "ingress:tcp:22-22:::/0", level: 3 }]);
  });

  it("IPv4 と IPv6 の両方は、2 つと数える", () => {
    expect(
      grantsOf(
        "aws_security_group",
        sg({
          from_port: 80,
          to_port: 80,
          protocol: "tcp",
          cidr_blocks: ["0.0.0.0/0"],
          ipv6_cidr_blocks: ["::/0"],
        }),
      ),
    ).toHaveLength(2);
  });

  it("全世界でない範囲は、数えない", () => {
    expect(
      keys(
        "aws_security_group",
        sg({ from_port: 22, to_port: 22, protocol: "tcp", cidr_blocks: ["10.0.0.0/8"] }),
      ),
    ).toEqual([]);
    expect(keys("aws_security_group", {})).toEqual([]);
    expect(keys("aws_security_group", null)).toEqual([]);
  });

  it("危険の大きさ: 80 と 443 だけは小、そのほかは中、データベースのポートを含む範囲とすべては大", () => {
    const level = (from: number, to: number, protocol: IacValue = "tcp"): number | undefined =>
      grantsOf(
        "aws_security_group",
        sg({ from_port: from, to_port: to, protocol, cidr_blocks: ["0.0.0.0/0"] }),
      )[0]?.level;
    expect(level(80, 80)).toBe(1);
    expect(level(443, 443)).toBe(1);
    expect(level(8080, 8080)).toBe(2);
    expect(level(80, 443)).toBe(2);
    expect(level(3306, 3306)).toBe(3);
    expect(level(1000, 2000)).toBe(3);
    expect(level(0, 65535)).toBe(3);
    expect(level(0, 0, "-1")).toBe(3);
    expect(level(0, 0, -1)).toBe(3);
    expect(level(1, 2)).toBe(2);
    for (const port of [22, 3389, 1433, 1521, 3306, 5432, 5439, 6379, 9200, 11211, 27017]) {
      expect(level(port, port)).toBe(3);
    }
  });

  it("ポートが決められないときは中。プロトコルがないときは、すべて", () => {
    const unknown = new HclUnresolved("var.p", []);
    expect(
      grantsOf(
        "aws_security_group",
        sg({ from_port: unknown, to_port: unknown, protocol: "tcp", cidr_blocks: ["0.0.0.0/0"] }),
      ),
    ).toMatchObject([{ key: "ingress:tcp:null-null:0.0.0.0/0", level: 2 }]);
    const all = grantsOf("aws_security_group", sg({ cidr_blocks: ["0.0.0.0/0"] }));
    expect(all).toMatchObject([{ level: 3 }]);
    expect(all[0]?.label).toBe(
      "全世界(0.0.0.0/0)から、すべてのプロトコル の すべてのポートへ入れる決め",
    );
    expect(
      grantsOf(
        "aws_security_group",
        sg({ from_port: 5, to_port: 9, protocol: "tcp", cidr_blocks: ["0.0.0.0/0"] }),
      )[0]?.label,
    ).toBe("全世界(0.0.0.0/0)から、tcp の 5〜9 番のポートへ入れる決め");
    expect(
      grantsOf(
        "aws_security_group",
        sg({ from_port: unknown, to_port: 1, protocol: "tcp", cidr_blocks: ["0.0.0.0/0"] }),
      )[0]?.label,
    ).toBe("全世界(0.0.0.0/0)から、tcp の 決められないポートへ入れる決め");
    expect(
      grantsOf(
        "aws_security_group",
        sg({ protocol: new HclUnresolved("x", []), cidr_blocks: ["0.0.0.0/0"] }),
      ),
    ).toMatchObject([{ level: 3 }]);
  });

  it("aws_security_group_rule は、ingress のときだけ読む", () => {
    const rule = { from_port: 22, to_port: 22, protocol: "tcp", cidr_blocks: ["0.0.0.0/0"] };
    expect(keys("aws_security_group_rule", { type: "ingress", ...rule })).toHaveLength(1);
    expect(keys("aws_security_group_rule", { type: "egress", ...rule })).toEqual([]);
    expect(keys("aws_security_group_rule", null)).toEqual([]);
    expect(
      keys("aws_security_group_rule", {
        type: "ingress",
        ...rule,
        cidr_blocks: [],
        ipv6_cidr_blocks: ["::/0"],
      }),
    ).toHaveLength(1);
  });

  it("aws_vpc_security_group_ingress_rule は、cidr_ipv4 と cidr_ipv6、ip_protocol を読む", () => {
    expect(
      grantsOf("aws_vpc_security_group_ingress_rule", {
        cidr_ipv4: "0.0.0.0/0",
        from_port: 22,
        to_port: 22,
        ip_protocol: "tcp",
      }),
    ).toMatchObject([{ key: "ingress:tcp:22-22:0.0.0.0/0", level: 3 }]);
    expect(
      keys("aws_vpc_security_group_ingress_rule", { cidr_ipv6: "::/0", ip_protocol: "-1" }),
    ).toHaveLength(1);
    expect(keys("aws_vpc_security_group_ingress_rule", { cidr_ipv4: "10.0.0.0/8" })).toEqual([]);
    expect(keys("aws_vpc_security_group_ingress_rule", null)).toEqual([]);
  });

  it("ネットワーク ACL: allow の、全世界からだけ。egress のルールは読まない", () => {
    const entry = { protocol: "tcp", from_port: 22, to_port: 22, cidr_block: "0.0.0.0/0" };
    expect(keys("aws_network_acl", { ingress: [{ ...entry, action: "allow" }] })).toHaveLength(1);
    expect(keys("aws_network_acl", { ingress: [{ ...entry, action: "ALLOW" }] })).toHaveLength(1);
    expect(keys("aws_network_acl", { ingress: [{ ...entry, action: "deny" }] })).toEqual([]);
    expect(keys("aws_network_acl", { ingress: [{ ...entry }] })).toEqual([]);
    expect(
      keys("aws_network_acl", {
        ingress: [{ ...entry, action: "allow", ipv6_cidr_block: "::/0", cidr_block: "10.0.0.0/8" }],
      }),
    ).toHaveLength(1);
    expect(keys("aws_network_acl_rule", { ...entry, rule_action: "allow" })).toHaveLength(1);
    expect(keys("aws_network_acl_rule", { ...entry, rule_action: "allow", egress: true })).toEqual(
      [],
    );
    expect(
      keys("aws_network_acl_rule", { ...entry, rule_action: "allow", egress: false }),
    ).toHaveLength(1);
    expect(keys("aws_network_acl_rule", { ...entry, rule_action: "deny" })).toEqual([]);
    expect(keys("aws_network_acl_rule", null)).toEqual([]);
    expect(keys("aws_network_acl", null)).toEqual([]);
  });
});

describe("通信経路: 経路、サブネット、データベース", () => {
  it("全世界への道が、インターネットゲートウェイを通るときは中", () => {
    expect(
      grantsOf("aws_route", {
        destination_cidr_block: "0.0.0.0/0",
        gateway_id: new HclRef("aws_internet_gateway.gw.id"),
      }),
    ).toMatchObject([{ key: "route:igw:0.0.0.0/0", level: 2, category: "network" }]);
    expect(
      grantsOf("aws_route", { destination_ipv6_cidr_block: "::/0", gateway_id: "igw-123" })[0]
        ?.label,
    ).toBe("全世界(::/0)へ、インターネットゲートウェイを通る道");
    expect(
      keys("aws_route", {
        destination_cidr_block: "0.0.0.0/0",
        gateway_id: new HclRef("aws_nat_gateway.n.id"),
      }),
    ).toEqual([]);
    expect(keys("aws_route", { destination_cidr_block: "0.0.0.0/0", gateway_id: "nat-1" })).toEqual(
      [],
    );
    expect(
      keys("aws_route", { destination_cidr_block: "10.0.0.0/8", gateway_id: "igw-1" }),
    ).toEqual([]);
    expect(keys("aws_route", { destination_cidr_block: "0.0.0.0/0" })).toEqual([]);
    expect(keys("aws_route", null)).toEqual([]);
  });

  it("経路表のブロックも、同じ", () => {
    expect(
      keys("aws_route_table", { route: [{ cidr_block: "0.0.0.0/0", gateway_id: "igw-1" }] }),
    ).toEqual(["route:igw:0.0.0.0/0"]);
    expect(
      keys("aws_route_table", { route: [{ cidr_block: "10.0.0.0/8", gateway_id: "igw-1" }] }),
    ).toEqual([]);
    expect(keys("aws_route_table", null)).toEqual([]);
  });

  it("サブネットの公開の住所と、データベースの公開", () => {
    expect(grantsOf("aws_subnet", { map_public_ip_on_launch: true })).toMatchObject([
      { key: "subnet:public-ip", level: 2 },
    ]);
    expect(keys("aws_subnet", { map_public_ip_on_launch: false })).toEqual([]);
    expect(keys("aws_subnet", null)).toEqual([]);
    expect(grantsOf("aws_db_instance", { publicly_accessible: true })).toMatchObject([
      { key: "db:public", level: 3 },
    ]);
    expect(keys("aws_db_instance", { publicly_accessible: false })).toEqual([]);
    expect(keys("aws_db_instance", null)).toEqual([]);
  });
});

describe("表にない種類", () => {
  it("決めごとは、ない", () => {
    expect(grantsOf("google_storage_bucket", { acl: "public-read" })).toEqual([]);
    expect(grantsOf("module", { source: "x" })).toEqual([]);
  });
});
