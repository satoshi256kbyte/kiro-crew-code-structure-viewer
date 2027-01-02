import { describe, expect, it } from "vitest";
import { createHclParser } from "../../src/adapters/hcl-parser";
import { createTemplateParser } from "../../src/adapters/template-parser";
import { loadIacDiagram } from "../../src/core/iac-diagram-service";
import type {
  GitPort,
  TemplateParserPort,
  TreeListPort,
  WorkListPort,
  WorkTreePort,
} from "../../src/core/ports";

const hcl = createHclParser();
const templates = createTemplateParser();

type Files = Record<string, string>;
interface Repo {
  base: Files;
  head: Files;
  /** 作業中のフォルダーのファイル(開かれているブランチのとき)。 */
  work?: Files;
  current?: string | null;
}

function fake(repo: Repo) {
  const reads: string[] = [];
  const paths = [...new Set([...Object.keys(repo.base), ...Object.keys(repo.head)])].sort();
  const changed = paths.filter((p) => repo.base[p] !== repo.head[p]);
  const status = (p: string): string =>
    repo.base[p] === undefined ? "A" : repo.head[p] === undefined ? "D" : "M";
  const git: GitPort & TreeListPort = {
    listBranches: () => Promise.resolve(["feature/x", "main"]),
    currentBranch: () => Promise.resolve(repo.current === undefined ? "feature/x" : repo.current),
    originHead: () => Promise.resolve(null),
    diff: () =>
      Promise.resolve({
        nameStatus: changed.flatMap((p) => [status(p), p]).join("\0") + "\0",
        numstat: changed.map((p) => `1\t1\t${p}`).join("\0") + "\0",
      }),
    fileDiff: () => Promise.resolve(""),
    readBranchFile(_branch, path) {
      reads.push(`branch:${path}`);
      return Promise.resolve(repo.head[path] ?? null);
    },
    readBaseFile(_base, _branch, path) {
      reads.push(`base:${path}`);
      return Promise.resolve(repo.base[path] ?? null);
    },
    findClassFiles: () => Promise.resolve([]),
    findBaseClassFiles: () => Promise.resolve([]),
    listBranchFiles: () => Promise.resolve(Object.keys(repo.head)),
    listBaseFiles: () => Promise.resolve(Object.keys(repo.base)),
  };
  const work: WorkTreePort & WorkListPort = {
    listWorkFiles(dir) {
      reads.push(`list:${dir}`);
      const prefix = `${dir}/`;
      return Promise.resolve(
        Object.keys(repo.work ?? {})
          .filter((p) => p.startsWith(prefix) && !p.slice(prefix.length).includes("/"))
          .map((p) => p.slice(prefix.length)),
      );
    },
    readWorkFile(path) {
      reads.push(`work:${path}`);
      return Promise.resolve(repo.work?.[path] ?? null);
    },
  };
  return { git, work, reads };
}

const load = async (
  repo: Repo,
  options: { source?: string; parser?: TemplateParserPort; noWork?: boolean; ref?: string } = {},
) => {
  const { git, work, reads } = fake(repo);
  const result = await loadIacDiagram(git, git, hcl, options.ref, {
    source: options.source,
    templateParser: options.parser ?? templates,
    workTree: options.noWork === true ? undefined : work,
  });
  if (!result.ok) return { error: result.error, reads };
  return { ...result.value, reads, error: null };
};
const value = async (repo: Repo, options: Parameters<typeof load>[1] = {}) => {
  const v = await load(repo, options);
  if (v.error !== null) throw new Error(v.error);
  return v as Exclude<typeof v, { error: string }> & { error: null };
};

const STACK = (ssh: string, action: string, extra = "") => `AWSTemplateFormatVersion: "2010-09-09"
Parameters:
  SshCidr:
    Type: String
    Default: ${ssh}
Resources:
  Vpc:
    Type: AWS::EC2::VPC
    Properties:
      CidrBlock: 10.0.0.0/16
  Web:
    Type: AWS::EC2::SecurityGroup
    Properties:
      VpcId: !Ref Vpc
      SecurityGroupIngress:
        - IpProtocol: tcp
          FromPort: 22
          ToPort: 22
          CidrIp: !Ref SshCidr
  App:
    Type: AWS::IAM::ManagedPolicy
    Properties:
      PolicyDocument:
        Version: "2012-10-17"
        Statement:
          - Effect: Allow
            Action: [${action}]
            Resource: !GetAtt Vpc.Arn
${extra}`;

describe("CloudFormation を読む", () => {
  it("テンプレートを中身で見つけ、状態、線、権限と通信経路の印を返す", async () => {
    const v = await value({
      base: {
        "cfn/stack.yaml": STACK("10.0.0.0/8", "s3:GetObject"),
        "cfn/gone.json": JSON.stringify({
          Resources: { Old: { Type: "AWS::SQS::Queue", Properties: {} } },
        }),
        "cfn/config.yaml": "name: a\nitems: [1]\n",
        "package.json": '{"name":"x"}',
      },
      head: {
        "cfn/stack.yaml": STACK("0.0.0.0/0", "s3:GetObject, s3:*"),
        "cfn/config.yaml": "name: b\nitems: [2]\n",
        "cfn/data.json": '{"Resources": "not a template", "note": "AWS::"}',
        "package.json": '{"name":"y"}',
        "cfn/new.template": "Resources:\n  Q:\n    Type: AWS::SQS::Queue\n",
      },
    });
    expect(v.sources).toEqual(["cloudformation"]);
    expect(v.source).toBe("cloudformation");
    expect(v.resources.map((r) => [r.id, r.status, r.type, r.name])).toEqual([
      ["cfn/new.template:Q", "added", "AWS::SQS::Queue", "Q"],
      ["cfn/stack.yaml:Web", "modified", "AWS::EC2::SecurityGroup", "Web"],
      ["cfn/stack.yaml:App", "modified", "AWS::IAM::ManagedPolicy", "App"],
      ["cfn/gone.json:Old", "deleted", "AWS::SQS::Queue", "Old"],
      ["cfn/stack.yaml:Vpc", "unchanged", "AWS::EC2::VPC", "Vpc"],
    ]);
    expect(v.edges).toContainEqual({ from: "cfn/stack.yaml:Web", to: "cfn/stack.yaml:Vpc" });
    expect(v.edges).toContainEqual({ from: "cfn/stack.yaml:App", to: "cfn/stack.yaml:Vpc" });
    const marks = (id: string) =>
      v.resources.find((r) => r.id === id)?.marks.map((m) => [m.category, m.direction, m.tone]);
    expect(marks("cfn/stack.yaml:Web")).toEqual([["network", "widened", "red"]]);
    expect(marks("cfn/stack.yaml:App")).toEqual([["permission", "widened", "red"]]);
    expect(v.summary).toEqual({ permissionWidened: 1, networkWidened: 1 });
    expect(v.notes).toMatchObject({
      unreadableFiles: 0,
      secretFiles: 0,
      dataSources: 0,
      baseMissing: false,
      cdkOutMissing: [],
      cdkOutStale: [],
    });
    // 名前で絞ったもの(package.json)と、印のないファイル(config.yaml)は、中身を読み取りにかけない
    expect(v.reads).not.toContain("branch:package.json");
    expect(v.reads).toContain("branch:cfn/config.yaml");
  });

  it("テンプレートでない YAML と JSON は、読み取りにかけない(印のない文字)", async () => {
    let parsed = 0;
    const counting: TemplateParserPort = {
      parse(path, source) {
        parsed += 1;
        return templates.parse(path, source);
      },
    };
    const v = await value(
      {
        base: { "a/config.yaml": "a: 1\n", "a/x.json": '{"a":1}' },
        head: { "a/config.yaml": "a: 2\n", "a/x.json": '{"a":2}' },
      },
      { parser: counting },
    );
    expect(parsed).toBe(0);
    expect(v.sources).toEqual([]);
    expect(v.source).toBeNull();
    expect(v.resources).toEqual([]);
  });

  it("印はあるが、テンプレートでないファイルは、何も出さない。`cdk.out` と `node_modules` の中は、対象にしない", async () => {
    const v = await value({
      base: {},
      head: {
        "a/x.yaml": "note: AWSTemplateFormatVersion\n",
        "cdk.out/S.template.json": '{"Resources":{"R":{"Type":"AWS::SQS::Queue"}}}',
        "node_modules/p/t.json": '{"Resources":{"R":{"Type":"AWS::SQS::Queue"}}}',
      },
    });
    expect(v.sources).toEqual(["cdk"]);
    expect(v.resources.map((r) => r.path)).toEqual(["cdk.out/S.template.json"]);
    expect(v.notes.unreadableFiles).toBe(0);
  });

  it("YAML の爆弾、壊れたテンプレートは、読まず、読めないファイルに数える", async () => {
    const lines = [
      "AWSTemplateFormatVersion: x",
      "Resources: {}",
      "a: &a [x, x, x, x, x, x, x, x, x]",
    ];
    let prev = "a";
    for (let i = 0; i < 9; i += 1) {
      const name = String.fromCharCode(98 + i);
      lines.push(`${name}: &${name} [${Array<string>(9).fill(`*${prev}`).join(", ")}]`);
      prev = name;
    }
    const v = await value({
      base: {},
      head: {
        "cfn/bomb.yaml": lines.join("\n"),
        "cfn/broken.yaml": "AWSTemplateFormatVersion: x\nResources: [",
        "cfn/ok.yaml": "Resources:\n  Q:\n    Type: AWS::SQS::Queue\n",
      },
    });
    expect(v.notes.unreadableFiles).toBe(2);
    expect(v.resources.map((r) => r.id)).toEqual(["cfn/ok.yaml:Q"]);
  });

  it("大きすぎるファイルは、読まない", async () => {
    const big = `AWSTemplateFormatVersion: x\nResources:\n  Q:\n    Type: AWS::SQS::Queue\n# ${"x".repeat(1_000_001)}\n`;
    const v = await value({ base: {}, head: { "cfn/big.yaml": big } });
    expect(v.notes.unreadableFiles).toBe(1);
    expect(v.resources).toEqual([]);
  });

  it("前と後の片方だけが読めないときは、ファイルごと、どちらの側でも使わない", async () => {
    const good = "Resources:\n  Q:\n    Type: AWS::SQS::Queue\n";
    const v = await value({
      base: { "cfn/a.yaml": "AWSTemplateFormatVersion: x\nResources: [" },
      head: { "cfn/a.yaml": good },
    });
    expect(v.notes.unreadableFiles).toBe(1);
    expect(v.resources).toEqual([]);
  });

  it("テンプレートでなくなったファイルは、前のリソースが、削除になる", async () => {
    const v = await value(
      {
        base: { "cfn/a.yaml": "Resources:\n  Q:\n    Type: AWS::SQS::Queue\n" },
        head: { "cfn/a.yaml": "AWS::Resources: none\n" },
      },
      { source: "cloudformation" },
    );
    expect(v.resources.map((r) => [r.id, r.status])).toEqual([["cfn/a.yaml:Q", "deleted"]]);
  });

  it("300 を超えるテンプレートは、超えた分を読めないファイルに数える", async () => {
    const head: Files = {};
    for (let i = 0; i < 305; i += 1) {
      head[`cfn/t${String(i).padStart(3, "0")}.yaml`] =
        `Resources:\n  Q:\n    Type: AWS::SQS::Queue\n`;
    }
    const v = await value({ base: {}, head });
    expect(v.sources).toEqual(["cloudformation"]);
    expect(v.notes.unreadableFiles).toBe(5);
    expect(v.resources).toHaveLength(200);
    expect(v.notes.truncated).toBe(true);
  });

  it("100 ファイルの変更を、3 秒以内に返す", async () => {
    const base: Files = {};
    const head: Files = {};
    for (let i = 0; i < 100; i += 1) {
      const n = String(i);
      base[`cfn/t${n}.yaml`] = STACK("10.0.0.0/8", "s3:GetObject");
      head[`cfn/t${n}.yaml`] = STACK("0.0.0.0/0", "s3:*");
    }
    const started = Date.now();
    const v = await value({ base, head });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(v.summary.networkWidened).toBe(100);
  });
});

describe("形式の選び方", () => {
  const repo: Repo = {
    base: {
      "infra/a.tf": 'resource "aws_vpc" "v" {\n cidr_block = "10.0.0.0/16"\n}',
      "infra/s.tfstate": "{}",
    },
    head: {
      "infra/a.tf": 'resource "aws_vpc" "v" {\n cidr_block = "10.0.0.0/8"\n}',
      "infra/s.tfstate": "{ }",
      "cfn/t.yaml": "Resources:\n  Q:\n    Type: AWS::SQS::Queue\n",
      "app/cdk.json": "{}",
    },
  };

  it("3 つの形式が、Terraform、CloudFormation、CDK の順に並ぶ。初めは、最初のもの", async () => {
    const v = await value(repo);
    expect(v.sources).toEqual(["terraform", "cloudformation", "cdk"]);
    expect(v.source).toBe("terraform");
    expect(v.resources.map((r) => r.id)).toEqual(["infra/aws_vpc.v"]);
    expect(v.notes.secretFiles).toBe(1);
  });

  it("形式を指すと、その形式を返す。秘密のファイルの数は、Terraform のときだけ", async () => {
    const cfn = await value(repo, { source: "cloudformation" });
    expect(cfn.source).toBe("cloudformation");
    expect(cfn.resources.map((r) => r.id)).toEqual(["cfn/t.yaml:Q"]);
    expect(cfn.notes.secretFiles).toBe(0);
    expect(cfn.sources).toEqual(["terraform", "cloudformation", "cdk"]);
    const cdk = await value(repo, { source: "cdk" });
    expect(cdk.source).toBe("cdk");
    expect(cdk.resources).toEqual([]);
    expect(cdk.notes.cdkOutMissing).toEqual(["app"]);
    expect(cdk.notes.secretFiles).toBe(0);
  });

  it("差にない形式を指すと、空で返す。知らない形式は、断る", async () => {
    const only = {
      base: {},
      head: { "cfn/t.yaml": "Resources:\n  Q:\n    Type: AWS::SQS::Queue\n" },
    };
    const tf = await value(only, { source: "terraform" });
    expect(tf.source).toBe("terraform");
    expect(tf.sources).toEqual(["cloudformation"]);
    expect(tf.resources).toEqual([]);
    const bad = await load(only, { source: "pulumi" });
    expect(bad.error).toBe("unknown-source");
  });

  it("読み取りの口がないときは、Terraform だけ", async () => {
    const { git } = fake(repo);
    const result = await loadIacDiagram(git, git, hcl, undefined);
    expect(result.ok && result.value.sources).toEqual(["terraform"]);
  });
});

const CDK_BASE = JSON.stringify({
  Resources: {
    Fn1234: {
      Type: "AWS::Lambda::Function",
      Properties: { Role: { "Fn::GetAtt": ["Role1", "Arn"] } },
      Metadata: { "aws:cdk:path": "ChatStack/ChatFunction/Resource" },
    },
    Role1: {
      Type: "AWS::IAM::Role",
      Properties: {
        ManagedPolicyArns: [
          {
            "Fn::Join": [
              "",
              ["arn:", { Ref: "AWS::Partition" }, ":iam::aws:policy/ReadOnlyAccess"],
            ],
          },
        ],
      },
      Metadata: { "aws:cdk:path": "ChatStack/ChatFunction/ServiceRole/Resource" },
    },
  },
});
const CDK_HEAD = CDK_BASE.replace("ReadOnlyAccess", "AdministratorAccess");

describe("CDK を読む", () => {
  it("コミットされた cdk.out を、基準と先頭で比べる。名前は、構成のパス", async () => {
    const v = await value({
      base: { "cdk/cdk.out/ChatStack.template.json": CDK_BASE, "cdk/cdk.out/manifest.json": "{}" },
      head: { "cdk/cdk.out/ChatStack.template.json": CDK_HEAD, "cdk/cdk.out/manifest.json": "{}" },
    });
    expect(v.sources).toEqual(["cdk"]);
    expect(v.resources.map((r) => [r.id, r.name, r.status])).toEqual([
      [
        "cdk/cdk.out/ChatStack.template.json:Role1",
        "ChatStack/ChatFunction/ServiceRole",
        "modified",
      ],
      ["cdk/cdk.out/ChatStack.template.json:Fn1234", "ChatStack/ChatFunction", "unchanged"],
    ]);
    expect(v.resources[0]?.marks.map((m) => [m.category, m.direction])).toEqual([
      ["permission", "widened"],
    ]);
    expect(v.edges).toEqual([
      {
        from: "cdk/cdk.out/ChatStack.template.json:Fn1234",
        to: "cdk/cdk.out/ChatStack.template.json:Role1",
      },
    ]);
    expect(v.notes).toMatchObject({ baseMissing: false, cdkOutMissing: [], unreadableFiles: 0 });
  });

  it("基準に cdk.out がないときは、比べない。すべて変更なしで、印も付けない", async () => {
    const v = await value({
      base: {},
      head: { "cdk/cdk.json": "{}", "cdk/cdk.out/ChatStack.template.json": CDK_HEAD },
    });
    expect(v.notes.baseMissing).toBe(true);
    expect(v.resources.map((r) => r.status)).toEqual(["unchanged", "unchanged"]);
    expect(v.resources.every((r) => r.marks.length === 0)).toBe(true);
    expect(v.summary).toEqual({ permissionWidened: 0, networkWidened: 0 });
  });

  it("先頭に cdk.out がないときは、そのフォルダーを知らせる(直下は `.`)。synth は動かさない", async () => {
    const { git, work, reads } = fake({ base: {}, head: { "cdk.json": "{}", "b/cdk.json": "{}" } });
    const result = await loadIacDiagram(git, git, hcl, undefined, {
      templateParser: templates,
      workTree: work,
    });
    if (!result.ok) throw new Error("失敗");
    expect(result.value.source).toBe("cdk");
    expect(result.value.resources).toEqual([]);
    expect(result.value.notes.cdkOutMissing).toEqual(["b", "."]);
    expect(
      reads.filter(
        (r) => !r.startsWith("list:") && !r.startsWith("work:") && !r.startsWith("branch:"),
      ),
    ).toEqual([]);
  });

  it("cdk.json の output を、リポジトリの中の相対パスのときだけ使う", async () => {
    const out = (output: unknown) => ({
      base: {},
      head: {
        "app/cdk.json": JSON.stringify({ output }),
        "app/build/S.template.json": CDK_HEAD,
        "app/cdk.out/T.template.json": CDK_BASE,
      },
    });
    const custom = await value(out("build"), { source: "cdk" });
    expect(custom.resources.every((r) => r.path === "app/build/S.template.json")).toBe(true);
    for (const bad of ["../x", "/abs", "a\\b", "", 3, null, "./", "a//b", "a/./b"]) {
      const v = await value(out(bad), { source: "cdk" });
      expect(v.resources.every((r) => r.path === "app/cdk.out/T.template.json")).toBe(true);
    }
    const broken = await value({
      base: {},
      head: { "app/cdk.json": "{", "app/cdk.out/T.template.json": CDK_BASE },
    });
    expect(broken.resources).toHaveLength(2);
    const nul = await value({
      base: {},
      head: { "app/cdk.json": "null", "app/cdk.out/T.template.json": CDK_BASE },
    });
    expect(nul.resources).toHaveLength(2);
  });

  it("開かれているブランチは、作業中のフォルダーの cdk.out を先に読む。コミットの cdk.out は、基準と比べる", async () => {
    const repo: Repo = {
      base: { "cdk/cdk.out/S.template.json": CDK_BASE },
      head: { "cdk/cdk.json": "{}", "cdk/cdk.out/S.template.json": CDK_BASE },
      work: {
        "cdk/cdk.out/S.template.json": CDK_HEAD,
        "cdk/cdk.out/manifest.json": "{}",
        "cdk/cdk.json": "{}",
      },
    };
    const v = await value(repo);
    expect(v.resources[0]).toMatchObject({
      id: "cdk/cdk.out/S.template.json:Role1",
      status: "modified",
    });
    expect(v.reads).toContain("work:cdk/cdk.out/S.template.json");
    // 開かれていないブランチは、作業中のフォルダーを読まない
    const other = await value({ ...repo, current: "main" }, { ref: "feature/x" });
    expect(other.resources.every((r) => r.status === "unchanged")).toBe(true);
    expect(other.reads.some((r) => r.startsWith("work:") || r.startsWith("list:"))).toBe(false);
    // 作業中のフォルダーの口がないときも、同じ
    const none = await value(repo, { noWork: true });
    expect(none.resources.every((r) => r.status === "unchanged")).toBe(true);
    // 作業中のフォルダーにないときは、コミットの cdk.out
    const empty = await value({ ...repo, work: {} });
    expect(empty.resources.every((r) => r.status === "unchanged")).toBe(true);
    expect(empty.notes.cdkOutMissing).toEqual([]);
  });

  it("作業中のフォルダーにだけ cdk.out があり、基準にないときは、比べない", async () => {
    const v = await value({
      base: {},
      head: { "cdk/cdk.json": "{}" },
      work: { "cdk/cdk.out/S.template.json": CDK_HEAD },
    });
    expect(v.notes.baseMissing).toBe(true);
    expect(v.resources).toHaveLength(2);
    expect(v.notes.cdkOutMissing).toEqual([]);
  });

  it("読めない cdk.out のテンプレートは、読めないファイルに数え、前後どちらの側でも使わない", async () => {
    const v = await value({
      base: { "cdk.out/A.template.json": "{", "cdk.out/B.template.json": CDK_BASE },
      head: { "cdk.out/A.template.json": CDK_HEAD, "cdk.out/B.template.json": CDK_HEAD },
    });
    expect(v.notes.unreadableFiles).toBe(1);
    expect(v.resources.every((r) => r.path === "cdk.out/B.template.json")).toBe(true);
    const head = await value({
      base: { "cdk.out/A.template.json": CDK_BASE },
      head: { "cdk.out/A.template.json": "{" },
    });
    expect(head.notes.unreadableFiles).toBe(1);
    expect(head.resources).toEqual([]);
  });

  it("cdk.out の直下の *.template.json だけを読む(入れ子、ほかの名前は読まない)", async () => {
    const v = await value({
      base: {},
      head: {
        "cdk.out/A.template.json": CDK_HEAD,
        "cdk.out/assembly-X/B.template.json": CDK_HEAD,
        "cdk.out/tree.json": "{}",
        "cdk.json": "{}",
      },
    });
    expect(new Set(v.resources.map((r) => r.path))).toEqual(new Set(["cdk.out/A.template.json"]));
  });
});
