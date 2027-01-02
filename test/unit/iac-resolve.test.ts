import { describe, expect, it } from "vitest";
import { createHclParser } from "../../src/adapters/hcl-parser";
import { HclRef, HclUnresolved, type IacResource } from "../../src/core/iac-model";
import { resolveFolder, type ResolvedFolder } from "../../src/core/iac-resolve";

const parser = createHclParser();

async function folder(
  files: Record<string, string>,
  dir = "infra",
): Promise<ResolvedFolder & { byId: (id: string) => IacResource }> {
  const documents = [];
  for (const [path, source] of Object.entries(files)) {
    const document = await parser.parse(path, source);
    if (document === null) throw new Error(`parse failed: ${path}`);
    documents.push({ path, document });
  }
  const resolved = resolveFolder(dir, documents);
  return {
    ...resolved,
    byId: (id) => {
      const found = resolved.resources.find((r) => r.id === id);
      if (found === undefined) throw new Error(`no resource ${id}`);
      return found;
    },
  };
}

describe("リソースの読み取り", () => {
  it("resource と module を、フォルダーつきの id で読む。variable、locals、terraform は、箱にしない", async () => {
    const f = await folder({
      "infra/a.tf": `
terraform { required_version = ">= 1" }
variable "x" { default = 1 }
locals { y = 2 }
resource "aws_vpc" "main" { cidr_block = "10.0.0.0/16" }
module "net" {
  source = "./modules/net"
  cidr   = "10.1.0.0/16"
}`,
    });
    expect(f.resources.map((r) => r.id)).toEqual(["infra/aws_vpc.main", "infra/module.net"]);
    const vpc = f.byId("infra/aws_vpc.main");
    expect(vpc).toMatchObject({
      type: "aws_vpc",
      name: "main",
      kind: "resource",
      dir: "infra",
      path: "infra/a.tf",
      source: null,
      count: null,
      notes: [],
      config: { cidr_block: "10.0.0.0/16" },
    });
    expect(f.byId("infra/module.net")).toMatchObject({
      type: "module",
      kind: "module",
      source: "./modules/net",
    });
  });

  it("リポジトリの直下のフォルダーは、id に、フォルダーを付けない", async () => {
    const f = await folder({ "a.tf": 'resource "aws_vpc" "main" {}' }, "");
    expect(f.resources.map((r) => r.id)).toEqual(["aws_vpc.main"]);
  });

  it("モジュールの source が決められないときは、null", async () => {
    const f = await folder({ "infra/a.tf": 'module "m" {\n source = var.where\n}' });
    expect(f.byId("infra/module.m").source).toBeNull();
  });

  it("ラベルが足りないブロックは、読み捨てる", async () => {
    const f = await folder({ "infra/a.tf": 'resource "aws_vpc" {}\nmodule {}' });
    expect(f.resources).toEqual([]);
  });

  it("入れ子のブロックは、種類の名前の、対応の一覧になる", async () => {
    const f = await folder({
      "infra/a.tf": `
resource "aws_security_group" "web" {
  ingress { from_port = 22 }
  ingress { from_port = 80 }
  egress { from_port = 0 }
}`,
    });
    expect(f.byId("infra/aws_security_group.web").config).toEqual({
      ingress: [{ from_port: 22 }, { from_port: 80 }],
      egress: [{ from_port: 0 }],
    });
  });

  it("同じフォルダーの、複数のファイルを、1 つの集まりとして読む", async () => {
    const f = await folder({
      "infra/vars.tf": 'variable "n" { default = "web" }',
      "infra/main.tf": 'resource "aws_instance" "a" {\n name = var.n\n}',
    });
    expect(f.byId("infra/aws_instance.a").config).toEqual({ name: "web" });
  });
});

describe("変数と locals の置き換え", () => {
  it("default が文字、数、真偽、一覧、対応のときは、置き換える", async () => {
    const f = await folder({
      "infra/a.tf": `
variable "s" { default = "a" }
variable "n" { default = 3 }
variable "b" { default = true }
variable "l" { default = ["x", "y"] }
variable "m" { default = { k = "v" } }
resource "r" "x" {
  s = var.s
  n = var.n
  b = var.b
  l = var.l
  m = var.m
}`,
    });
    expect(f.byId("infra/r.x").config).toEqual({
      s: "a",
      n: 3,
      b: true,
      l: ["x", "y"],
      m: { k: "v" },
    });
  });

  it("default がない、式、参照を含むときは、未解決", async () => {
    const f = await folder({
      "infra/a.tf": `
variable "none" {}
variable "expr" { default = aws_vpc.main.id }
variable "fn" { default = upper("a") }
resource "r" "x" {
  a = var.none
  b = var.expr
  c = var.fn
  d = var.missing
}`,
    });
    const config = f.byId("infra/r.x").config;
    for (const key of ["a", "b", "c", "d"]) expect(config[key]).toBeInstanceOf(HclUnresolved);
    expect((config["a"] as HclUnresolved).text).toBe("var.none");
    expect(f.byId("infra/r.x").notes).toEqual(["unresolved"]);
  });

  it("var.x.y のように、奥をたどる参照は、未解決にしない(参照のまま)", async () => {
    const f = await folder({
      "infra/a.tf": 'variable "o" { default = { a = 1 } }\nresource "r" "x" {\n v = var.o.a\n}',
    });
    expect(f.byId("infra/r.x").config["v"]).toEqual(new HclRef("var.o.a"));
  });

  it("locals を置き換える。locals の中の変数も置き換える", async () => {
    const f = await folder({
      "infra/a.tf": `
variable "cidr" { default = "10.0.0.0/8" }
locals {
  a = "fixed"
  b = [local.a, var.cidr]
}
resource "r" "x" {
  v = local.b
  w = local.a
}`,
    });
    expect(f.byId("infra/r.x").config).toEqual({ v: ["fixed", "10.0.0.0/8"], w: "fixed" });
  });

  it("locals の循環と、ない local は、未解決", async () => {
    const f = await folder({
      "infra/a.tf": `
locals {
  a = local.b
  b = local.a
}
resource "r" "x" {
  v = local.a
  w = local.nope
}`,
    });
    const config = f.byId("infra/r.x").config;
    expect(config["w"]).toBeInstanceOf(HclUnresolved);
    expect(JSON.stringify(config["v"])).toContain("local.");
  });

  it("文字の中の式は、すべてが文字や数のときだけ、1 つの文字にする", async () => {
    const f = await folder({
      "infra/a.tf": `
variable "env" { default = "prod" }
variable "n" { default = 2 }
resource "r" "x" {
  a = "app-\${var.env}-\${var.n}"
  b = "app-\${var.nothing}"
  c = "x-\${aws_vpc.main.id}"
}`,
    });
    const config = f.byId("infra/r.x").config;
    expect(config["a"]).toBe("app-prod-2");
    expect(config["b"]).toBeInstanceOf(HclUnresolved);
    expect((config["b"] as HclUnresolved).text).toBe('"app-${var.nothing}"');
    expect((config["c"] as HclUnresolved).refs).toEqual(["aws_vpc.main.id"]);
  });

  it("jsonencode は、中の値として読む。ほかの関数は、未解決で、中の参照を残す", async () => {
    const f = await folder({
      "infra/a.tf": `
resource "r" "x" {
  a = jsonencode({ A = [1, "b"] })
  b = upper(aws_vpc.main.id)
  c = jsonencode(1, 2)
}`,
    });
    const config = f.byId("infra/r.x").config;
    expect(config["a"]).toEqual({ A: [1, "b"] });
    expect((config["b"] as HclUnresolved).refs).toEqual(["aws_vpc.main.id"]);
    expect(config["c"]).toBeInstanceOf(HclUnresolved);
  });

  it("式が深すぎるときは、未解決で止める", async () => {
    const lines = ["locals {", "  l0 = 1"];
    for (let i = 1; i <= 30; i += 1) lines.push(`  l${String(i)} = local.l${String(i - 1)}`);
    lines.push("}", 'resource "r" "x" {', "  v = local.l30", "}");
    const f = await folder({ "infra/a.tf": lines.join("\n") });
    expect(f.byId("infra/r.x").config["v"]).toBeInstanceOf(HclUnresolved);
  });
});

describe("メモと数", () => {
  it("count が数なら数を持つ。数でなければ、メモ count。for_each と dynamic も、メモ", async () => {
    const f = await folder({
      "infra/a.tf": `
variable "n" { default = 4 }
resource "r" "fixed" { count = 2 }
resource "r" "var" { count = var.n }
resource "r" "dyn" { count = length(var.list) }
resource "r" "each" { for_each = toset(["a"]) }
resource "r" "dynamic" {
  dynamic "ingress" {
    for_each = var.x
    content { port = 1 }
  }
}
resource "r" "plain" {}`,
    });
    expect(f.byId("infra/r.fixed")).toMatchObject({ count: 2, notes: [] });
    expect(f.byId("infra/r.var")).toMatchObject({ count: 4, notes: [] });
    expect(f.byId("infra/r.dyn")).toMatchObject({ count: null, notes: ["count", "unresolved"] });
    expect(f.byId("infra/r.each").notes).toEqual(["for-each", "unresolved"]);
    expect(f.byId("infra/r.dynamic")).toMatchObject({ notes: ["dynamic"], config: {} });
    expect(f.byId("infra/r.plain")).toMatchObject({ count: null, notes: [] });
  });

  it("入れ子のブロックの中の dynamic も、メモにする", async () => {
    const f = await folder({
      "infra/a.tf": `
resource "r" "x" {
  outer {
    dynamic "inner" {
      for_each = var.x
      content {}
    }
  }
}`,
    });
    expect(f.byId("infra/r.x").notes).toEqual(["dynamic"]);
  });

  it("データは、数だけを返す", async () => {
    const f = await folder({
      "infra/a.tf":
        'data "aws_caller_identity" "me" {}\ndata "aws_ami" "x" {}\nresource "r" "x" {}',
    });
    expect(f.dataSources).toBe(2);
    expect(f.resources).toHaveLength(1);
  });
});

describe("指している先", () => {
  it("同じフォルダーの、リソースとモジュールを指す。自分自身、var、local、data、ないものは、含めない", async () => {
    const f = await folder({
      "infra/a.tf": `
variable "v" { default = "x" }
resource "aws_vpc" "main" {}
module "net" { source = "./n" }
resource "aws_subnet" "a" {
  vpc_id = aws_vpc.main.id
  m      = module.net.id
  me     = aws_subnet.a.id
  v      = var.v
  d      = data.aws_ami.x.id
  missing = aws_nothing.x.id
  cond   = true ? aws_vpc.main.arn : aws_vpc.other.arn
  depends_on = [aws_vpc.main]
}`,
    });
    expect(f.byId("infra/aws_subnet.a").refs).toEqual(["infra/aws_vpc.main", "infra/module.net"]);
  });

  it("フォルダーがリポジトリの直下のときの id", async () => {
    const f = await folder(
      { "a.tf": 'resource "aws_vpc" "m" {}\nresource "aws_subnet" "a" {\n v = aws_vpc.m.id\n}' },
      "",
    );
    expect(f.byId("aws_subnet.a").refs).toEqual(["aws_vpc.m"]);
  });
});

describe("IAM のポリシーのデータ", () => {
  it("statement を、Statement の形にして、.json の参照と置き換える", async () => {
    const f = await folder({
      "infra/a.tf": `
data "aws_iam_policy_document" "d" {
  statement {
    effect    = "Allow"
    actions   = ["s3:*"]
    resources = ["*"]
    principals {
      type        = "AWS"
      identifiers = ["*"]
    }
  }
  statement {
    actions   = ["s3:Get*"]
    resources = ["arn:x"]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    principals {
      type        = "Service"
      identifiers = ["a.amazonaws.com"]
    }
  }
  statement {
    actions = ["x:y"]
  }
}
resource "aws_iam_policy" "p" {
  policy = data.aws_iam_policy_document.d.json
  other  = data.aws_iam_policy_document.nope.json
  deep   = data.aws_iam_policy_document.d.json.x
}`,
    });
    const config = f.byId("infra/aws_iam_policy.p").config;
    expect(config["policy"]).toEqual({
      Statement: [
        {
          Effect: "Allow",
          Action: ["s3:*"],
          Resource: ["*"],
          Principal: { AWS: ["*"] },
        },
        {
          Effect: "Allow",
          Action: ["s3:Get*"],
          Resource: ["arn:x"],
          Principal: { AWS: ["*"], Service: ["a.amazonaws.com"] },
        },
        { Effect: "Allow", Action: ["x:y"], Resource: [] },
      ],
    });
    expect(config["other"]).toEqual(new HclRef("data.aws_iam_policy_document.nope.json"));
    expect(config["deep"]).toEqual(new HclRef("data.aws_iam_policy_document.d.json.x"));
  });

  it(".tf.json の statement(一覧)も読む", async () => {
    const files = {
      "infra/a.tf.json": JSON.stringify({
        data: {
          aws_iam_policy_document: {
            d: { statement: [{ effect: "Deny", actions: ["*"], resources: ["*"] }] },
          },
        },
        resource: { aws_iam_policy: { p: { policy: "${data.aws_iam_policy_document.d.json}" } } },
      }),
    };
    const f = await folder(files);
    expect(f.byId("infra/aws_iam_policy.p").config["policy"]).toEqual({
      Statement: [{ Effect: "Deny", Action: ["*"], Resource: ["*"] }],
    });
  });
});
