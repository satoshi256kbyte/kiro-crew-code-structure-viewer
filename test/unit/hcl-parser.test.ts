import { describe, expect, it } from "vitest";
import { createHclParser } from "../../src/adapters/hcl-parser";
import {
  HclCall,
  HclRef,
  HclTemplate,
  HclUnresolved,
  type HclBlock,
  type HclValue,
} from "../../src/core/iac-model";

const parser = createHclParser();
const parse = async (source: string, path = "main.tf"): Promise<readonly HclBlock[]> =>
  (await parser.parse(path, source))?.blocks ?? [];
const attr = (block: HclBlock | undefined, name: string): HclValue | undefined =>
  block?.body.attrs.find((a) => a.name === name)?.value;

describe("HCL の読み取り", () => {
  it("ブロックの種類、名前、属性、入れ子のブロックを読む", async () => {
    const [res] = await parse(`
resource "aws_security_group" "web" {
  name = "a"
  count = 2
  on = true
  off = false
  nothing = null
  neg = -1
  ingress {
    from_port = 22
  }
}`);
    expect(res?.type).toBe("resource");
    expect(res?.labels).toEqual(["aws_security_group", "web"]);
    expect(attr(res, "name")).toBe("a");
    expect(attr(res, "count")).toBe(2);
    expect(attr(res, "on")).toBe(true);
    expect(attr(res, "off")).toBe(false);
    expect(attr(res, "nothing")).toBeNull();
    expect(attr(res, "neg")).toBe(-1);
    expect(res?.body.blocks[0]?.type).toBe("ingress");
    expect(attr(res?.body.blocks[0], "from_port")).toBe(22);
  });

  it("参照は、添字を落とした道にする", async () => {
    const [res] = await parse(`
resource "aws_instance" "web" {
  a = aws_vpc.main.id
  b = aws_instance.other[0].id
  c = module.net.subnet_id
}`);
    expect(attr(res, "a")).toEqual(new HclRef("aws_vpc.main.id"));
    expect(attr(res, "b")).toEqual(new HclRef("aws_instance.other.id"));
    expect(attr(res, "c")).toEqual(new HclRef("module.net.subnet_id"));
  });

  it("一覧と対応を読む。鍵は、名前でも文字でもよい", async () => {
    const [res] = await parse(`
resource "x" "y" {
  list = ["a", 1, true]
  map = { Name = "web", "Env" = var.env, 3 = "n" }
}`);
    expect(attr(res, "list")).toEqual(["a", 1, true]);
    expect(attr(res, "map")).toEqual({ Name: "web", Env: new HclRef("var.env"), "3": "n" });
  });

  it("対応の鍵が式のときは、未解決にする", async () => {
    const [res] = await parse(`
resource "x" "y" {
  map = { (var.k) = "v" }
}`);
    expect(attr(res, "map")).toBeInstanceOf(HclUnresolved);
  });

  it("文字の中の式は、部分に分ける", async () => {
    const [locals, res] = await parse(`
locals {
  n = "x-\${var.cidr}"
}
resource "x" "y" {
  plain = "a\${"b"}"
}`);
    const n = attr(locals, "n");
    expect(n).toBeInstanceOf(HclTemplate);
    expect((n as HclTemplate).parts).toEqual(["x-", new HclRef("var.cidr")]);
    expect((attr(res, "plain") as HclTemplate).parts).toEqual(["a", "b"]);
  });

  it("ヒアドキュメントは、文字として読む", async () => {
    const [res] = await parse(`
resource "x" "y" {
  p = <<EOT
{"a": 1}
EOT
}`);
    expect(attr(res, "p")).toBeInstanceOf(HclTemplate);
    expect((attr(res, "p") as HclTemplate).parts).toEqual(['{"a": 1}']);
  });

  it("関数の呼び出しは、名前と引数を持つ", async () => {
    const [res] = await parse(`
resource "x" "y" {
  p = jsonencode({ A = [1] })
  q = concat(["a"], var.x)
  r = merge(var.a...)
}`);
    const p = attr(res, "p");
    expect(p).toBeInstanceOf(HclCall);
    expect((p as HclCall).name).toBe("jsonencode");
    expect((p as HclCall).args).toEqual([{ A: [1] }]);
    expect(attr(res, "q")).toBeInstanceOf(HclCall);
    expect(attr(res, "r")).toBeInstanceOf(HclUnresolved);
  });

  it("条件、演算、for、添字つきの参照は、未解決にして、中で指している先を残す", async () => {
    const [res] = await parse(`
resource "x" "y" {
  c = var.a ? aws_vpc.main.id : "none"
  d = var.a + 1
  e = [for s in aws_subnet.all : s.id]
  f = aws_subnet.all[*].id
}`);
    const c = attr(res, "c") as HclUnresolved;
    expect(c).toBeInstanceOf(HclUnresolved);
    expect(c.refs).toContain("aws_vpc.main.id");
    expect(c.text).toBe('var.a ? aws_vpc.main.id : "none"');
    expect(attr(res, "d")).toBeInstanceOf(HclUnresolved);
    const e = attr(res, "e") as HclUnresolved;
    expect(e.refs).toContain("aws_subnet.all");
    expect(attr(res, "f")).toBeInstanceOf(HclUnresolved);
  });

  it("式の文字は、200 文字までにする", async () => {
    const long = "a".repeat(300);
    const [res] = await parse(`resource "x" "y" {\n  c = var.a ? "${long}" : 1\n}`);
    expect((attr(res, "c") as HclUnresolved).text).toHaveLength(200);
  });

  it("dynamic ブロックも、ブロックとして読む", async () => {
    const [res] = await parse(`
resource "x" "y" {
  dynamic "ingress" {
    for_each = var.rules
    content {
      port = ingress.value
    }
  }
}`);
    expect(res?.body.blocks[0]?.type).toBe("dynamic");
    expect(res?.body.blocks[0]?.labels).toEqual(["ingress"]);
  });

  it("ラベルが名前のブロックと、ラベルのないブロックを読む", async () => {
    const blocks = await parse(`
variable "cidr" {
  default = "0.0.0.0/0"
}
locals {
  a = 1
}
terraform {
  required_version = ">= 1"
}
`);
    expect(blocks.map((b) => b.type)).toEqual(["variable", "locals", "terraform"]);
    expect(blocks[0]?.labels).toEqual(["cidr"]);
    expect(blocks[1]?.labels).toEqual([]);
  });

  it("形が崩れているファイルは、null", async () => {
    expect(await parser.parse("main.tf", 'resource "a" "b" {\n  x = \n')).toBeNull();
  });

  it("空のファイルは、ブロックがない", async () => {
    expect((await parser.parse("main.tf", ""))?.blocks).toEqual([]);
  });
});

describe("JSON の読み取り(.tf.json)", () => {
  it("resource、data、module、variable、locals を、HCL と同じ形で読む", async () => {
    const doc = await parser.parse(
      "main.tf.json",
      JSON.stringify({
        resource: {
          aws_security_group: {
            web: { name: "a", vpc_id: "${aws_vpc.main.id}", tags: { n: "x-${var.y}" } },
          },
        },
        data: { aws_iam_policy_document: { d: { statement: [{ effect: "Allow" }] } } },
        module: { net: { source: "./net" } },
        variable: { cidr: { default: "10.0.0.0/8" } },
        locals: { a: 1 },
      }),
    );
    const blocks = doc?.blocks ?? [];
    expect(blocks.map((b) => [b.type, ...b.labels])).toEqual([
      ["resource", "aws_security_group", "web"],
      ["data", "aws_iam_policy_document", "d"],
      ["module", "net"],
      ["variable", "cidr"],
      ["locals"],
    ]);
    expect(attr(blocks[0], "vpc_id")).toEqual(new HclRef("aws_vpc.main.id"));
    const tags = attr(blocks[0], "tags") as Record<string, HclValue>;
    expect(tags["n"]).toBeInstanceOf(HclUnresolved);
    expect(attr(blocks[3], "default")).toBe("10.0.0.0/8");
  });

  it("同じ種類が複数あるときの、対応の一覧を読む", async () => {
    const doc = await parser.parse(
      "a.tf.json",
      JSON.stringify({
        resource: [{ aws_s3_bucket: { a: { acl: "private" } } }, { aws_s3_bucket: { b: [{}] } }],
      }),
    );
    expect(doc?.blocks.map((b) => b.labels)).toEqual([
      ["aws_s3_bucket", "a"],
      ["aws_s3_bucket", "b"],
    ]);
  });

  it("添字つきの参照は、添字を落とす。数、真偽、null、一覧もそのまま", async () => {
    const doc = await parser.parse(
      "a.tf.json",
      JSON.stringify({
        resource: {
          x: { y: { a: "${aws_vpc.main[0].id}", b: 1, c: true, d: null, e: ["a"] } },
        },
      }),
    );
    const b = doc?.blocks[0];
    expect(attr(b, "a")).toEqual(new HclRef("aws_vpc.main.id"));
    expect([attr(b, "b"), attr(b, "c"), attr(b, "d"), attr(b, "e")]).toEqual([
      1,
      true,
      null,
      ["a"],
    ]);
  });

  it("壊れた JSON と、対応でない JSON は、null", async () => {
    expect(await parser.parse("a.tf.json", "{")).toBeNull();
    expect(await parser.parse("a.tf.json", "[]")).toBeNull();
  });
});
