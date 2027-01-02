import { describe, expect, it } from "vitest";
import { HclRef, HclUnresolved, type IacValue } from "../../src/core/iac-model";
import { grantsOf } from "../../src/core/iac-rules";

type Config = { [key: string]: IacValue };
const keys = (type: string, config: Config | null): string[] =>
  grantsOf(type, config)
    .map((g) => g.key)
    .sort();
const doc = (statement: Config | Config[]): Config => ({
  Version: "2012-10-17",
  Statement: statement,
});
const WORLD = "0.0.0.0/0";

describe("CloudFormation の権限", () => {
  const wide = doc({ Effect: "Allow", Action: ["s3:*", "*"], Resource: "*" });

  it.each(["AWS::IAM::Policy", "AWS::IAM::ManagedPolicy", "AWS::S3::BucketPolicy"])(
    "%s は、PolicyDocument を見る",
    (type) => {
      expect(keys(type, { PolicyDocument: wide })).toEqual([
        "action:*",
        "action:s3:*",
        "resource:*",
      ]);
      expect(keys(type, { Policies: [{ PolicyDocument: wide }] })).toEqual([]);
      expect(keys(type, null)).toEqual([]);
    },
  );

  it("Role は、AssumeRolePolicyDocument と、インラインの Policies を見る。Principal が * は大", () => {
    const role = grantsOf("AWS::IAM::Role", {
      AssumeRolePolicyDocument: doc({
        Effect: "Allow",
        Principal: { AWS: "*" },
        Action: "sts:AssumeRole",
      }),
      Policies: [{ PolicyName: "a", PolicyDocument: wide }, { PolicyName: "b" }],
    });
    expect(role.map((g) => g.key).sort()).toEqual([
      "action:*",
      "action:s3:*",
      "principal:*",
      "resource:*",
    ]);
    expect(role.find((g) => g.key === "principal:*")?.level).toBe(3);
  });

  it("User と Group は、インラインの Policies だけを見る", () => {
    for (const type of ["AWS::IAM::User", "AWS::IAM::Group"]) {
      expect(keys(type, { Policies: [{ PolicyDocument: wide }] })).toEqual([
        "action:*",
        "action:s3:*",
        "resource:*",
      ]);
      expect(keys(type, { AssumeRolePolicyDocument: wide })).toEqual([]);
    }
  });

  it("ManagedPolicyArns の AdministratorAccess は大。ほかの管理ポリシーは数えない", () => {
    const arns = [
      "arn:aws:iam::aws:policy/ReadOnlyAccess",
      "arn:aws:iam::aws:policy/AdministratorAccess",
    ];
    for (const type of ["AWS::IAM::Role", "AWS::IAM::User", "AWS::IAM::Group"]) {
      expect(grantsOf(type, { ManagedPolicyArns: arns }).map((g) => [g.key, g.level])).toEqual([
        ["managed:admin", 3],
      ]);
      expect(keys(type, { ManagedPolicyArns: [arns[0] ?? ""] })).toEqual([]);
    }
    // CDK の書き方(疑似パラメーターを含む文字)
    expect(
      keys("AWS::IAM::Role", {
        ManagedPolicyArns: ["arn:${AWS::Partition}:iam::aws:policy/AdministratorAccess"],
      }),
    ).toEqual(["managed:admin"]);
  });

  it("S3 の AccessControl。書かれていないもの、ほかの値は、数えない", () => {
    expect(
      grantsOf("AWS::S3::Bucket", { AccessControl: "PublicReadWrite" }).map((g) => [
        g.key,
        g.level,
      ]),
    ).toEqual([["s3-acl:public-read-write", 3]]);
    expect(
      grantsOf("AWS::S3::Bucket", { AccessControl: "PublicRead" }).map((g) => [g.key, g.level]),
    ).toEqual([["s3-acl:public-read", 2]]);
    expect(keys("AWS::S3::Bucket", { AccessControl: "AuthenticatedRead" })).toEqual([
      "s3-acl:authenticated-read",
    ]);
    expect(keys("AWS::S3::Bucket", { AccessControl: "Private" })).toEqual([]);
    expect(keys("AWS::S3::Bucket", {})).toEqual([]);
    expect(keys("AWS::S3::Bucket", null)).toEqual([]);
  });

  it("S3 の公開の遮断は、書かれているときだけ数える。true 以外(書かれていないもの、文字の false)は、1 つ 2", () => {
    const block = (c: Config): Config => ({ PublicAccessBlockConfiguration: c });
    expect(
      keys(
        "AWS::S3::Bucket",
        block({
          BlockPublicAcls: true,
          BlockPublicPolicy: true,
          IgnorePublicAcls: true,
          RestrictPublicBuckets: true,
        }),
      ),
    ).toEqual([]);
    expect(
      keys(
        "AWS::S3::Bucket",
        block({
          BlockPublicAcls: "true",
          BlockPublicPolicy: true,
          IgnorePublicAcls: true,
          RestrictPublicBuckets: true,
        }),
      ),
    ).toEqual([]);
    expect(
      keys(
        "AWS::S3::Bucket",
        block({ BlockPublicAcls: false, BlockPublicPolicy: "false", IgnorePublicAcls: true }),
      ),
    ).toEqual([
      "s3-pab:block_public_acls",
      "s3-pab:block_public_policy",
      "s3-pab:restrict_public_buckets",
    ]);
    expect(grantsOf("AWS::S3::Bucket", block({}))).toHaveLength(4);
    expect(grantsOf("AWS::S3::Bucket", block({}))[0]?.level).toBe(2);
    // 未解決は数えない。書かれていなければ、数えない
    expect(
      keys(
        "AWS::S3::Bucket",
        block({
          BlockPublicAcls: new HclUnresolved("x", []),
          BlockPublicPolicy: true,
          IgnorePublicAcls: true,
          RestrictPublicBuckets: true,
        }),
      ),
    ).toEqual([]);
    expect(keys("AWS::S3::Bucket", { PublicAccessBlockConfiguration: "x" })).toEqual([]);
  });
});

describe("CloudFormation の通信経路", () => {
  it("セキュリティグループの SecurityGroupIngress。全世界の 22 は大、80 と 443 は小、ほかは中", () => {
    const grants = grantsOf("AWS::EC2::SecurityGroup", {
      SecurityGroupIngress: [
        { IpProtocol: "tcp", FromPort: 22, ToPort: 22, CidrIp: WORLD },
        { IpProtocol: "tcp", FromPort: "443", ToPort: "443", CidrIp: WORLD },
        { IpProtocol: "tcp", FromPort: 8080, ToPort: 8080, CidrIpv6: "::/0" },
        { IpProtocol: "tcp", FromPort: 22, ToPort: 22, CidrIp: "10.0.0.0/8" },
      ],
    });
    expect(grants.map((g) => [g.key, g.level])).toEqual([
      ["ingress:tcp:22-22:0.0.0.0/0", 3],
      ["ingress:tcp:443-443:0.0.0.0/0", 1],
      ["ingress:tcp:8080-8080:::/0", 2],
    ]);
    expect(grants[0]?.label).toBe("全世界(0.0.0.0/0)から、tcp の 22 番のポートへ入れる決め");
    expect(
      keys("AWS::EC2::SecurityGroup", {
        SecurityGroupEgress: [{ IpProtocol: "-1", CidrIp: WORLD }],
      }),
    ).toEqual([]);
  });

  it("IpProtocol が -1(ポートなし)は、すべてのポートで大", () => {
    const grants = grantsOf("AWS::EC2::SecurityGroup", {
      SecurityGroupIngress: [{ IpProtocol: -1, CidrIp: WORLD }],
    });
    expect(grants.map((g) => [g.key, g.level])).toEqual([["ingress:-1:null-null:0.0.0.0/0", 3]]);
  });

  it("SecurityGroupIngress のリソースは、それ自身が 1 つの決め。ポートが未解決なら、中", () => {
    expect(
      keys("AWS::EC2::SecurityGroupIngress", {
        IpProtocol: "tcp",
        FromPort: 22,
        ToPort: 22,
        CidrIp: WORLD,
      }),
    ).toEqual(["ingress:tcp:22-22:0.0.0.0/0"]);
    expect(
      keys("AWS::EC2::SecurityGroupIngress", {
        IpProtocol: "tcp",
        FromPort: 22,
        ToPort: 22,
        CidrIp: "10.0.0.0/8",
      }),
    ).toEqual([]);
    expect(keys("AWS::EC2::SecurityGroupIngress", null)).toEqual([]);
    const open = grantsOf("AWS::EC2::SecurityGroupIngress", {
      IpProtocol: "tcp",
      FromPort: new HclUnresolved("x", []),
      ToPort: new HclUnresolved("x", []),
      CidrIpv6: "::/0",
    });
    expect(open.map((g) => g.level)).toEqual([2]);
  });

  it("ネットワーク ACL のエントリは、allow の、出口でない、全世界からだけ", () => {
    const entry = (c: Config): Config => ({
      RuleAction: "allow",
      CidrBlock: WORLD,
      Protocol: 6,
      PortRange: { From: 22, To: 22 },
      ...c,
    });
    expect(grantsOf("AWS::EC2::NetworkAclEntry", entry({})).map((g) => [g.key, g.level])).toEqual([
      ["ingress:6:22-22:0.0.0.0/0", 3],
    ]);
    expect(keys("AWS::EC2::NetworkAclEntry", entry({ RuleAction: "ALLOW" }))).toHaveLength(1);
    expect(keys("AWS::EC2::NetworkAclEntry", entry({ RuleAction: "deny" }))).toEqual([]);
    expect(keys("AWS::EC2::NetworkAclEntry", entry({ Egress: true }))).toEqual([]);
    expect(keys("AWS::EC2::NetworkAclEntry", entry({ Egress: "true" }))).toEqual([]);
    expect(keys("AWS::EC2::NetworkAclEntry", entry({ Egress: false }))).toHaveLength(1);
    expect(keys("AWS::EC2::NetworkAclEntry", entry({ CidrBlock: "10.0.0.0/8" }))).toEqual([]);
    expect(
      keys(
        "AWS::EC2::NetworkAclEntry",
        entry({ CidrBlock: undefined as unknown as IacValue, Ipv6CidrBlock: "::/0" }),
      ),
    ).toEqual(["ingress:6:22-22:::/0"]);
    expect(keys("AWS::EC2::NetworkAclEntry", null)).toEqual([]);
    // すべてのプロトコルで、ポートの範囲がない
    expect(
      grantsOf(
        "AWS::EC2::NetworkAclEntry",
        entry({ Protocol: -1, PortRange: undefined as unknown as IacValue }),
      ).map((g) => g.level),
    ).toEqual([3]);
    // ポートの範囲がない tcp は、決められないポート(中)
    expect(
      grantsOf(
        "AWS::EC2::NetworkAclEntry",
        entry({ PortRange: undefined as unknown as IacValue }),
      ).map((g) => g.level),
    ).toEqual([2]);
  });

  it("ルートは、全世界への道が、インターネットゲートウェイを通るときだけ", () => {
    const igw = new HclRef("AWS::EC2::InternetGateway.Igw");
    expect(keys("AWS::EC2::Route", { DestinationCidrBlock: WORLD, GatewayId: igw })).toEqual([
      "route:igw:0.0.0.0/0",
    ]);
    expect(
      keys("AWS::EC2::Route", { DestinationIpv6CidrBlock: "::/0", GatewayId: "igw-123" }),
    ).toEqual(["route:igw:::/0"]);
    expect(
      keys("AWS::EC2::Route", {
        DestinationCidrBlock: WORLD,
        GatewayId: new HclRef("AWS::EC2::NatGateway.Nat"),
      }),
    ).toEqual([]);
    expect(keys("AWS::EC2::Route", { DestinationCidrBlock: WORLD, NatGatewayId: igw })).toEqual([]);
    expect(keys("AWS::EC2::Route", { DestinationCidrBlock: "10.0.0.0/8", GatewayId: igw })).toEqual(
      [],
    );
    expect(keys("AWS::EC2::Route", null)).toEqual([]);
    expect(
      grantsOf("AWS::EC2::Route", { DestinationCidrBlock: WORLD, GatewayId: igw })[0]?.level,
    ).toBe(2);
  });

  it("サブネットの公開の住所と、データベースの公開。true と文字の true", () => {
    expect(
      grantsOf("AWS::EC2::Subnet", { MapPublicIpOnLaunch: true }).map((g) => [g.key, g.level]),
    ).toEqual([["subnet:public-ip", 2]]);
    expect(keys("AWS::EC2::Subnet", { MapPublicIpOnLaunch: "true" })).toEqual(["subnet:public-ip"]);
    expect(keys("AWS::EC2::Subnet", { MapPublicIpOnLaunch: false })).toEqual([]);
    expect(keys("AWS::EC2::Subnet", null)).toEqual([]);
    expect(
      grantsOf("AWS::RDS::DBInstance", { PubliclyAccessible: true }).map((g) => [g.key, g.level]),
    ).toEqual([["db:public", 3]]);
    expect(keys("AWS::RDS::DBInstance", { PubliclyAccessible: "true" })).toEqual(["db:public"]);
    expect(keys("AWS::RDS::DBInstance", { PubliclyAccessible: false })).toEqual([]);
    expect(keys("AWS::RDS::DBInstance", null)).toEqual([]);
  });

  it("表にない種類は、決めごとがない", () => {
    expect(
      keys("AWS::SQS::Queue", { PolicyDocument: doc({ Effect: "Allow", Action: "*" }) }),
    ).toEqual([]);
  });
});
