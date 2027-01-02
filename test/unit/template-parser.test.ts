import { describe, expect, it } from "vitest";
import { createTemplateParser } from "../../src/adapters/template-parser";

const parser = createTemplateParser();
const yaml = (source: string) => parser.parse("t.yaml", source);

describe("テンプレートの読み取り(YAML の短い書き方)", () => {
  it("`!Ref`、`!Sub`、`!Join`、`!If`、`!Condition` を、長い書き方にそろえる", () => {
    expect(
      yaml(`
A: !Ref Foo
B: !Sub "x-\${Foo}"
C: !Join ["-", [a, !Ref Foo]]
D: !If [Cond, 1, !Ref "AWS::NoValue"]
E: !Condition Cond
F: !Base64 |
  hello
`),
    ).toEqual({
      A: { Ref: "Foo" },
      B: { "Fn::Sub": "x-${Foo}" },
      C: { "Fn::Join": ["-", ["a", { Ref: "Foo" }]] },
      D: { "Fn::If": ["Cond", 1, { Ref: "AWS::NoValue" }] },
      E: { Condition: "Cond" },
      F: { "Fn::Base64": "hello\n" },
    });
  });

  it("`!GetAtt` は、文字でも一覧でも、[論理 ID, 属性] にする", () => {
    expect(
      yaml(
        "A: !GetAtt Bucket.Arn\nB: !GetAtt [Bucket, Arn]\nC: !GetAtt Lone\nD: !GetAtt Fn.Outputs.X",
      ),
    ).toEqual({
      A: { "Fn::GetAtt": ["Bucket", "Arn"] },
      B: { "Fn::GetAtt": ["Bucket", "Arn"] },
      C: { "Fn::GetAtt": ["Lone"] },
      D: { "Fn::GetAtt": ["Fn", "Outputs.X"] },
    });
  });

  it("長い書き方も、そのまま読む。数、真偽、null、一覧、入れ子の対応も読む", () => {
    expect(yaml('A: {"Ref": "Foo"}\nB: [1, true, null, "x"]\nC:\n  D:\n    E: 1.5')).toEqual({
      A: { Ref: "Foo" },
      B: [1, true, null, "x"],
      C: { D: { E: 1.5 } },
    });
  });

  it("文字でないスカラー(日時など)は、型づけず、文字か数にする。空の文書は null", () => {
    expect(yaml("A: 2001-12-14\nB: .inf")).toEqual({ A: "2001-12-14", B: "Infinity" });
    expect(yaml("")).toBeNull();
  });

  it("エイリアスを展開する。数が上限を超えたら、読まない(YAML の爆弾)", () => {
    expect(yaml("A: &a [1, 2]\nB: *a")).toEqual({ A: [1, 2], B: [1, 2] });
    const lines = ["a: &a [x, x, x, x, x, x, x, x, x]"];
    let prev = "a";
    for (let i = 0; i < 9; i += 1) {
      const name = String.fromCharCode(98 + i);
      lines.push(`${name}: &${name} [${Array(9).fill(`*${prev}`).join(", ")}]`);
      prev = name;
    }
    expect(yaml(lines.join("\n"))).toBeNull();
    const many = ["a: &a 1", ...Array.from({ length: 101 }, (_, i) => `k${String(i)}: *a`)];
    expect(yaml(many.join("\n"))).toBeNull();
    const ok = ["a: &a 1", ...Array.from({ length: 100 }, (_, i) => `k${String(i)}: *a`)];
    expect(yaml(ok.join("\n"))).not.toBeNull();
  });

  it("深すぎる入れ子、節が多すぎるもの、読み取りの誤り、キーの重複、マージキー、複雑なキーは、読まない", () => {
    expect(yaml("a: ".concat("[".repeat(70), "]".repeat(70)))).toBeNull();
    expect(yaml(`a: [${Array(200_001).fill("1").join(",")}]`)).toBeNull();
    expect(yaml("a: [1, 2")).toBeNull();
    expect(yaml("a: 1\na: 2")).toBeNull();
    expect(yaml("a: &x {b: 1}\nc:\n  <<: *x")).toBeNull();
    expect(yaml("? [a, b]\n: 1")).toBeNull();
  });

  it("コードにつながるタグ(`!!js/function` など)は、値にならず、タグの名前を持つ値として残る(実行されない)", () => {
    const value = yaml("a: !!js/function 'function () { return 1 }'\nb: !Foo bar") as {
      a: unknown;
      b: unknown;
    };
    expect(typeof value.a).not.toBe("function");
    expect(value.b).toEqual({ "Fn::Foo": "bar" });
  });
});

describe("テンプレートの読み取り(JSON)", () => {
  it("JSON を読む。`__proto__` は、ふつうのキーで、持ち物を汚さない", () => {
    const value = parser.parse(
      "t.json",
      '{"a": [1, {"b": null}], "__proto__": {"x": 1}}',
    ) as Record<string, unknown>;
    expect(Object.keys(value)).toEqual(["a", "__proto__"]);
    expect(({} as { x?: number }).x).toBeUndefined();
    expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
  });

  it("壊れた JSON、深すぎる入れ子、節が多すぎるものは、読まない", () => {
    expect(parser.parse("t.json", "{")).toBeNull();
    expect(parser.parse("t.json", `${"[".repeat(70)}${"]".repeat(70)}`)).toBeNull();
    expect(parser.parse("t.json", `[${Array(200_001).fill("1").join(",")}]`)).toBeNull();
  });

  it(".json でない名前は、YAML として読む(JSON は YAML の一部)", () => {
    expect(parser.parse("t.template", '{"Resources": {}}')).toEqual({ Resources: {} });
  });
});
