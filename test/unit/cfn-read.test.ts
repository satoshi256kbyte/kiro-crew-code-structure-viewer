import { describe, expect, it } from "vitest";
import { readTemplate } from "../../src/core/cfn-read";
import {
  HclRef,
  HclUnresolved,
  type IacResource,
  type TemplateValue,
} from "../../src/core/iac-model";

const read = (
  template: TemplateValue,
  naming: "cloudformation" | "cdk" = "cloudformation",
): IacResource[] => readTemplate("cfn/t.yaml", template, naming) ?? [];
const one = (template: TemplateValue, id = "R"): IacResource => {
  const found = read(template).find((r) => r.id === `cfn/t.yaml:${id}`);
  if (found === undefined) throw new Error("リソースがない");
  return found;
};
const resource = (
  props: TemplateValue,
  extra: Record<string, TemplateValue> = {},
): TemplateValue => ({
  Type: "AWS::S3::Bucket",
  Properties: props,
  ...extra,
});
const tpl = (
  resources: Record<string, TemplateValue>,
  rest: Record<string, TemplateValue> = {},
): TemplateValue => ({ AWSTemplateFormatVersion: "2010-09-09", ...rest, Resources: resources });

describe("テンプレートの見分け", () => {
  it("Resources の対応がないものは、テンプレートでない", () => {
    expect(readTemplate("a.yaml", { name: "x" }, "cloudformation")).toBeNull();
    expect(readTemplate("a.yaml", { Resources: [] }, "cloudformation")).toBeNull();
    expect(readTemplate("a.yaml", ["x"], "cloudformation")).toBeNull();
    expect(readTemplate("a.yaml", "x", "cloudformation")).toBeNull();
    expect(readTemplate("a.yaml", null, "cloudformation")).toBeNull();
  });

  it("バージョンがないとき、種類が AWS:: か Custom:: のリソースがあればテンプレート。なければ違う", () => {
    expect(
      readTemplate("a.yaml", { Resources: { A: { Type: "AWS::S3::Bucket" } } }, "cloudformation"),
    ).toHaveLength(1);
    expect(
      readTemplate("a.yaml", { Resources: { A: { Type: "Custom::X" } } }, "cloudformation"),
    ).toHaveLength(1);
    expect(
      readTemplate("a.yaml", { Resources: { A: { Type: "Other::X" } } }, "cloudformation"),
    ).toBeNull();
    expect(readTemplate("a.yaml", { Resources: { A: "x" } }, "cloudformation")).toBeNull();
    expect(readTemplate("a.yaml", { Resources: { A: { Type: 1 } } }, "cloudformation")).toBeNull();
    expect(
      readTemplate(
        "a.yaml",
        { AWSTemplateFormatVersion: "2010-09-09", Resources: {} },
        "cloudformation",
      ),
    ).toEqual([]);
  });

  it("種類のないもの、対応でないものは、読み飛ばす", () => {
    const list = read(tpl({ A: { Properties: {} }, B: "x", C: { Type: "AWS::SQS::Queue" } }));
    expect(list.map((r) => r.name)).toEqual(["C"]);
  });
});

describe("リソースの形", () => {
  it("種類、論理 ID、id(パス:論理 ID)、フォルダー、パス、設定を持つ", () => {
    const r = one(tpl({ R: resource({ BucketName: "b", Versioning: { Status: "Enabled" } }) }));
    expect(r).toMatchObject({
      id: "cfn/t.yaml:R",
      type: "AWS::S3::Bucket",
      name: "R",
      kind: "resource",
      dir: "cfn",
      path: "cfn/t.yaml",
      source: null,
      count: null,
      notes: [],
      refs: [],
      config: { BucketName: "b", Versioning: { Status: "Enabled" } },
    });
  });

  it("Properties がない、対応でないときは、設定が空", () => {
    expect(one(tpl({ R: { Type: "AWS::SQS::Queue" } })).config).toEqual({});
    expect(one(tpl({ R: { Type: "AWS::SQS::Queue", Properties: "x" } })).config).toEqual({});
    expect(
      one(tpl({ R: { Type: "AWS::SQS::Queue", Properties: { Ref: "AWS::NoValue" } } })).config,
    ).toEqual({});
    expect(
      one(tpl({ R: { Type: "AWS::SQS::Queue", Properties: { "Fn::ImportValue": "x" } } })).config,
    ).toEqual({});
  });

  it("CDK では、箱の名前が、構成のパス(末尾の /Resource を除く)。ないときは論理 ID", () => {
    const template = tpl({
      A: { Type: "AWS::Lambda::Function", Metadata: { "aws:cdk:path": "S/Fn/Resource" } },
      B: { Type: "AWS::SQS::Queue", Metadata: { "aws:cdk:path": "S/Q" } },
      C: { Type: "AWS::SQS::Queue", Metadata: { "aws:cdk:path": "" } },
      D: { Type: "AWS::SQS::Queue", Metadata: "x" },
      E: { Type: "AWS::SQS::Queue" },
    });
    const names = Object.fromEntries(
      (readTemplate("o/S.template.json", template, "cdk") ?? []).map((r): [string, string] => [
        r.id.split(":")[1] ?? "",
        r.name,
      ]),
    );
    expect(names).toEqual({ A: "S/Fn", B: "S/Q", C: "C", D: "D", E: "E" });
    // CloudFormation では、パスを使わない
    expect(read(template).map((r) => r.name)).toEqual(["A", "B", "C", "D", "E"]);
  });
});

describe("参照と線", () => {
  const base = {
    Vpc: { Type: "AWS::EC2::VPC" },
    Igw: { Type: "AWS::EC2::InternetGateway" },
  };

  it("Ref と GetAtt は、参照になり、線の先になる", () => {
    const list = read(
      tpl({
        ...base,
        R: resource({
          A: { Ref: "Vpc" },
          B: { "Fn::GetAtt": ["Igw", "Arn"] },
          C: { "Fn::GetAtt": "Igw.Arn.X" },
          D: { "Fn::GetAtt": "Igw" },
        }),
      }),
    );
    const r = list.find((x) => x.name === "R");
    expect(r?.config["A"]).toEqual(new HclRef("AWS::EC2::VPC.Vpc"));
    expect(r?.config["B"]).toEqual(new HclRef("AWS::EC2::InternetGateway.Igw.Arn"));
    expect(r?.config["C"]).toEqual(new HclRef("AWS::EC2::InternetGateway.Igw.Arn.X"));
    expect(r?.config["D"]).toEqual(new HclRef("AWS::EC2::InternetGateway.Igw"));
    expect([...(r?.refs ?? [])].sort()).toEqual(["cfn/t.yaml:Igw", "cfn/t.yaml:Vpc"]);
  });

  it("DependsOn(文字と一覧)と、Sub の中の参照も、線になる。知らない名前と、自分自身は、線にならない", () => {
    const refs = (
      props: TemplateValue,
      extra: Record<string, TemplateValue> = {},
    ): readonly string[] => one(tpl({ ...base, R: resource(props, extra) })).refs;
    expect(refs({}, { DependsOn: "Vpc" })).toEqual(["cfn/t.yaml:Vpc"]);
    expect(refs({}, { DependsOn: ["Vpc", "Igw", "Nope"] })).toEqual([
      "cfn/t.yaml:Vpc",
      "cfn/t.yaml:Igw",
    ]);
    expect(refs({ A: { "Fn::Sub": "x-${Vpc}-${Igw.Arn}-${AWS::Region}-${!Nope}" } })).toEqual([
      "cfn/t.yaml:Vpc",
      "cfn/t.yaml:Igw",
    ]);
    expect(refs({ A: { "Fn::Sub": ["${Vpc}-${X}", { X: { Ref: "Igw" } }] } })).toEqual([
      "cfn/t.yaml:Vpc",
      "cfn/t.yaml:Igw",
    ]);
    expect(refs({ A: { Ref: "Nope" }, B: { Ref: "R" } })).toEqual([]);
    expect(refs({ A: [{ Ref: 5 }, { "Fn::GetAtt": 3 }, { "Fn::Sub": 1 }] })).toEqual([]);
    expect(refs({ A: { "Fn::If": ["C", { Ref: "Vpc" }, { Ref: "Igw" }] } })).toEqual([
      "cfn/t.yaml:Vpc",
      "cfn/t.yaml:Igw",
    ]);
  });

  it("Sub の変数名は、線にならない", () => {
    const r = one(tpl({ ...base, R: resource({ A: { "Fn::Sub": ["${Vpc}", { Vpc: "x" }] } }) }));
    expect(r.refs).toEqual([]);
  });
});

describe("パラメーター", () => {
  const withParams = (params: TemplateValue, props: TemplateValue): IacResource =>
    one(tpl({ R: resource(props) }, { Parameters: params }));

  it("既定値が文字、数、真偽のとき、Ref を置き換える", () => {
    const r = withParams(
      {
        S: { Type: "String", Default: "a" },
        N: { Type: "Number", Default: 3 },
        B: { Type: "String", Default: false },
      },
      { A: { Ref: "S" }, B: { Ref: "N" }, C: { Ref: "B" } },
    );
    expect(r.config).toEqual({ A: "a", B: 3, C: false });
    expect(r.notes).toEqual([]);
  });

  it("既定値がない、NoEcho(真偽でも文字でも)、SSM の値、一覧、対応でない定義は、未解決", () => {
    const r = withParams(
      {
        None: { Type: "String" },
        Secret: { Type: "String", Default: "x", NoEcho: true },
        Secret2: { Type: "String", Default: "x", NoEcho: "true" },
        Ssm: { Type: "AWS::SSM::Parameter::Value<String>", Default: "/a/b" },
        Lst: { Type: "CommaDelimitedList", Default: ["a"] },
        Bad: "x",
      },
      {
        A: { Ref: "None" },
        B: { Ref: "Secret" },
        C: { Ref: "Secret2" },
        D: { Ref: "Ssm" },
        E: { Ref: "Lst" },
        F: { Ref: "Bad" },
      },
    );
    for (const key of ["A", "B", "C", "D", "E", "F"])
      expect(r.config[key]).toBeInstanceOf(HclUnresolved);
    expect(r.notes).toEqual(["unresolved"]);
  });

  it("NoEcho が false の文字でも、置き換える。疑似パラメーター単独は未解決、NoValue は、その設定を消す", () => {
    const r = withParams(
      { P: { Type: "String", Default: "x", NoEcho: "false" } },
      {
        A: { Ref: "P" },
        B: { Ref: "AWS::Region" },
        C: { Ref: "AWS::NoValue" },
        D: [1, { Ref: "AWS::NoValue" }],
        E: { Ref: 5 },
      },
    );
    expect(r.config["A"]).toBe("x");
    expect((r.config["B"] as HclUnresolved).text).toBe("${AWS::Region}");
    expect(Object.keys(r.config)).toEqual(["A", "B", "D", "E"]);
    expect(r.config["D"]).toEqual([1]);
    expect(r.config["E"]).toBeInstanceOf(HclUnresolved);
  });
});

describe("文字をつくる関数", () => {
  const props = (
    value: TemplateValue,
    params: TemplateValue = {},
    extra: Record<string, TemplateValue> = {},
  ) =>
    one(
      tpl(
        { Vpc: { Type: "AWS::EC2::VPC" }, R: resource({ V: value }) },
        { Parameters: params, ...extra },
      ),
    ).config["V"];

  it("Join は、文字、数、真偽、リソースの参照、疑似パラメーターを、1 つの文字にする", () => {
    expect(
      props({
        "Fn::Join": [
          "",
          ["arn:", { Ref: "AWS::Partition" }, ":iam::aws:policy/AdministratorAccess"],
        ],
      }),
    ).toBe("arn:${AWS::Partition}:iam::aws:policy/AdministratorAccess");
    expect(
      props({
        "Fn::Join": ["-", ["a", 1, true, { "Fn::GetAtt": ["Vpc", "Arn"] }, { Ref: "Vpc" }]],
      }),
    ).toBe("a-1-true-${Vpc.Arn}-${Vpc}");
  });

  it("Join は、決まらないもの、形の違うものを、未解決にする", () => {
    for (const v of [
      { "Fn::Join": ["", [{ "Fn::ImportValue": "x" }]] },
      { "Fn::Join": ["", [{ Ref: "Nope" }]] },
      { "Fn::Join": ["", "x"] },
      { "Fn::Join": [1, ["a"]] },
      { "Fn::Join": [""] },
      { "Fn::Join": "x" },
    ]) {
      expect(props(v)).toBeInstanceOf(HclUnresolved);
    }
  });

  it("Sub は、変数、既定値のあるパラメーター、リソース、疑似パラメーター、エスケープを読む", () => {
    expect(
      props(
        { "Fn::Sub": ["${P}-${V}-${Vpc.Arn}-${AWS::Region}-${!Lit}", { V: "v" }] },
        { P: { Type: "String", Default: "p" } },
      ),
    ).toBe("p-v-${Vpc.Arn}-${AWS::Region}-${Lit}");
    expect(props({ "Fn::Sub": "no vars" })).toBe("no vars");
    expect(props({ "Fn::Sub": ["${V}", { V: { Ref: "Vpc" } }] })).toBe("${Vpc}");
  });

  it("Sub は、決まらないもの、形の違うものを、未解決にする", () => {
    for (const v of [
      { "Fn::Sub": "${Unknown}" },
      { "Fn::Sub": ["${V}", { V: { "Fn::ImportValue": "x" } }] },
      { "Fn::Sub": 1 },
      { "Fn::Sub": [1, {}] },
    ]) {
      expect(props(v)).toBeInstanceOf(HclUnresolved);
    }
    // 変数の値が、文字にならないときの、未解決の式には、元の式が入る
    const bad = props({ "Fn::Sub": "${Unknown}" }) as HclUnresolved;
    expect(bad.text).toBe('Fn::Sub: "${Unknown}"');
  });

  it("Base64 は、中の値として読む", () => {
    expect(props({ "Fn::Base64": "hi" })).toBe("hi");
  });

  it("式の文字は、200 文字までに切る", () => {
    const long = props({ "Fn::ImportValue": "x".repeat(500) }) as HclUnresolved;
    expect(long.text).toHaveLength(200);
  });
});

describe("Conditions、Mappings、If、Select", () => {
  const run = (value: TemplateValue, rest: Record<string, TemplateValue>) =>
    one(tpl({ R: resource({ V: value }) }, rest)).config["V"];
  const conditions: Record<string, TemplateValue> = {
    Prod: { "Fn::Equals": [{ Ref: "Env" }, "prod"] },
    NotProd: { "Fn::Not": [{ Condition: "Prod" }] },
    Both: { "Fn::And": [{ Condition: "Prod" }, { "Fn::Equals": ["a", "a"] }] },
    Either: { "Fn::Or": [{ Condition: "Prod" }, { "Fn::Equals": ["a", "b"] }] },
    Unknown: { "Fn::Equals": [{ Ref: "Free" }, "x"] },
    AndUnknown: { "Fn::And": [{ Condition: "Unknown" }, { "Fn::Equals": ["a", "a"] }] },
    AndFalse: { "Fn::And": [{ Condition: "Unknown" }, { "Fn::Equals": ["a", "b"] }] },
    OrTrue: { "Fn::Or": [{ Condition: "Unknown" }, { "Fn::Equals": ["a", "a"] }] },
    Loop: { Condition: "Loop" },
    Empty: { "Fn::And": [] },
    Weird: "x",
    NoArgs: { "Fn::Equals": "x" },
    NotNot: { "Fn::Not": [] },
    Other: { "Fn::Foo": [] },
    BadCond: { Condition: 1 },
    Num: { "Fn::Equals": [{ Ref: "N" }, "3"] },
  };
  const params = { Env: { Type: "String", Default: "prod" }, N: { Type: "Number", Default: 3 } };
  const cond = (name: string) =>
    run({ "Fn::If": [name, "yes", "no"] }, { Parameters: params, Conditions: conditions });

  it("決まる条件は、選ばれた方を読む", () => {
    expect(cond("Prod")).toBe("yes");
    expect(cond("NotProd")).toBe("no");
    expect(cond("Both")).toBe("yes");
    expect(cond("Either")).toBe("yes");
    expect(cond("OrTrue")).toBe("yes");
    expect(cond("AndFalse")).toBe("no");
    expect(cond("Num")).toBe("yes");
  });

  it("決まらない条件、読めない条件は、未解決", () => {
    for (const name of [
      "Unknown",
      "AndUnknown",
      "Loop",
      "Empty",
      "Weird",
      "NoArgs",
      "NotNot",
      "Other",
      "BadCond",
      "Missing",
    ]) {
      expect(cond(name)).toBeInstanceOf(HclUnresolved);
    }
    expect(run({ "Fn::If": [1, "a", "b"] }, {})).toBeInstanceOf(HclUnresolved);
    expect(
      run({ "Fn::If": ["Prod", "a"] }, { Parameters: params, Conditions: conditions }),
    ).toBeInstanceOf(HclUnresolved);
  });

  it("If の選ばれなかった方が NoValue でも、設定を消す", () => {
    const r = one(
      tpl(
        { R: resource({ V: { "Fn::If": ["Prod", { Ref: "AWS::NoValue" }, 1] }, W: 2 }) },
        { Parameters: params, Conditions: conditions },
      ),
    );
    expect(r.config).toEqual({ W: 2 });
  });

  it("リソースの Condition が偽なら、リソースを出さない。真なら出す。決まらないなら、未解決の断り付きで出す", () => {
    const list = read(
      tpl(
        {
          Off: { Type: "AWS::SQS::Queue", Condition: "NotProd" },
          On: { Type: "AWS::SQS::Queue", Condition: "Prod" },
          Maybe: { Type: "AWS::SQS::Queue", Condition: "Unknown" },
          Plain: { Type: "AWS::SQS::Queue", Condition: 1 },
        },
        { Parameters: params, Conditions: conditions },
      ),
    );
    expect(list.map((r) => [r.name, r.notes])).toEqual([
      ["On", []],
      ["Maybe", ["unresolved"]],
      ["Plain", []],
    ]);
  });

  it("FindInMap は、3 つの引数が決まり、値があるときだけ引く", () => {
    const maps = {
      Mappings: { M: { k1: { k2: "found" } } },
      Parameters: { K: { Type: "String", Default: "k1" } },
    };
    expect(run({ "Fn::FindInMap": ["M", { Ref: "K" }, "k2"] }, maps)).toBe("found");
    for (const v of [
      { "Fn::FindInMap": ["M", "k1", "zz"] },
      { "Fn::FindInMap": ["X", "k1", "k2"] },
      { "Fn::FindInMap": ["M", "k1"] },
      { "Fn::FindInMap": ["M", { Ref: "Free" }, "k2"] },
      { "Fn::FindInMap": "x" },
      { "Fn::FindInMap": ["M", "zz", "k2"] },
    ]) {
      expect(run(v, maps)).toBeInstanceOf(HclUnresolved);
    }
    expect(run({ "Fn::FindInMap": ["M", "k1", "k2"] }, { Mappings: "x" })).toBeInstanceOf(
      HclUnresolved,
    );
  });

  it("Select は、番号と一覧が決まるときだけ引く", () => {
    expect(run({ "Fn::Select": [1, ["a", "b"]] }, {})).toBe("b");
    expect(run({ "Fn::Select": ["0", ["a"]] }, {})).toBe("a");
    for (const v of [
      { "Fn::Select": [5, ["a"]] },
      { "Fn::Select": [-1, ["a"]] },
      { "Fn::Select": [0, { "Fn::GetAZs": "" }] },
      { "Fn::Select": [{ Ref: "Free" }, ["a"]] },
      { "Fn::Select": "x" },
    ]) {
      expect(run(v, {})).toBeInstanceOf(HclUnresolved);
    }
  });

  it("そのほかの関数は、未解決。ImportValue、Split、GetAZs", () => {
    for (const name of [
      "Fn::ImportValue",
      "Fn::Split",
      "Fn::GetAZs",
      "Fn::Cidr",
      "Fn::Transform",
    ]) {
      expect(run({ [name]: "x" }, {})).toBeInstanceOf(HclUnresolved);
    }
  });

  it("深すぎる入れ子は、未解決", () => {
    let deep: TemplateValue = "x";
    for (let i = 0; i < 40; i += 1) deep = [deep];
    expect(JSON.stringify(run(deep, {}))).toContain("深すぎる");
  });
});

describe("入れ子のスタック、マクロ、繰り返し", () => {
  it("入れ子のスタックは、モジュールの箱。元の場所を持つ。決まらないときは null", () => {
    const list = read(
      tpl({
        N: { Type: "AWS::CloudFormation::Stack", Properties: { TemplateURL: "https://x/y.yaml" } },
        S: { Type: "AWS::Serverless::Application", Properties: { Location: "loc" } },
        U: {
          Type: "AWS::CloudFormation::Stack",
          Properties: { TemplateURL: { "Fn::ImportValue": "u" } },
        },
        V: { Type: "AWS::CloudFormation::Stack" },
      }),
    );
    expect(list.map((r) => [r.kind, r.source])).toEqual([
      ["module", "https://x/y.yaml"],
      ["module", "loc"],
      ["module", null],
      ["module", null],
    ]);
  });

  it("Transform があると、すべてのリソースに macro が付く。Fn::ForEach は、1 つの箱", () => {
    const list = read(
      tpl(
        {
          A: { Type: "AWS::SQS::Queue" },
          "Fn::ForEach::Topics": ["T", ["a"], { "T${T}": { Type: "AWS::SNS::Topic" } }],
        },
        { Transform: "AWS::LanguageExtensions" },
      ),
    );
    expect(list.map((r) => [r.type, r.name, r.notes])).toEqual([
      ["AWS::SQS::Queue", "A", ["macro"]],
      ["Fn::ForEach", "Topics", ["for-each", "macro"]],
    ]);
    const plain = read(tpl({ "Fn::ForEach::X": [] }));
    expect(plain[0]?.notes).toEqual(["for-each"]);
    expect(plain[0]?.id).toBe("cfn/t.yaml:Fn::ForEach::X");
  });
});

describe("値の扱い", () => {
  it("`__proto__` のキーは、ふつうのキーで、持ち物を汚さない", () => {
    const value = JSON.parse(
      '{"AWSTemplateFormatVersion":"x","Resources":{"R":{"Type":"AWS::SQS::Queue","Properties":{"__proto__":{"polluted":1}}}}}',
    ) as TemplateValue;
    const r = readTemplate("a.json", value, "cloudformation")?.[0];
    expect(Object.keys(r?.config ?? {})).toEqual(["__proto__"]);
    expect(({} as { polluted?: number }).polluted).toBeUndefined();
  });
});
