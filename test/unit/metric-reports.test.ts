import { describe, expect, it } from "vitest";
import {
  bindReport,
  parseCobertura,
  parseEslint,
  parseLcov,
  parseLizard,
  parseRadon,
  parseReport,
  splitCsvLine,
} from "../../src/core/metric-reports";

const entries = (m: ReadonlyMap<string, number> | null): [string, number][] =>
  m === null ? [] : [...m];

describe("parseCobertura", () => {
  const xml = (classes: string): string =>
    `<?xml version="1.0" ?><coverage line-rate="0.5"><packages><package><classes>${classes}</classes></package></packages></coverage>`;

  it("line の hits から、実行された行の割合を出す(小数第 1 位)", () => {
    const lines = [1, 2, 3].map(
      (n) => `<line number="${String(n)}" hits="${n === 3 ? "0" : "1"}"/>`,
    );
    const r = parseCobertura(
      xml(
        `<class name="a.py" filename="lib/a.py" line-rate="0.1"><lines>${lines.join("")}</lines></class>`,
      ),
    );
    expect(entries(r)).toEqual([["lib/a.py", 66.7]]);
  });
  it("line がないときは、line-rate(%)を使う", () => {
    const r = parseCobertura(xml('<class filename="a.py" line-rate="0.855"><lines/></class>'));
    expect(entries(r)).toEqual([["a.py", 85.5]]);
  });
  it("同じファイルの複数のクラスは、行を重ねて数える(同じ行は、どれかが実行していれば実行)", () => {
    const r = parseCobertura(
      xml(
        '<class filename="a.py"><lines><line number="1" hits="0"/><line number="2" hits="1"/></lines></class>' +
          '<class filename="a.py"><lines><line number="1" hits="3"/></lines></class>',
      ),
    );
    expect(entries(r)).toEqual([["a.py", 100]]);
  });
  it("属性の順や、単一引用符、XML の文字参照を読む", () => {
    const r = parseCobertura(
      xml("<class line-rate='1' filename='a&amp;b/&#x41;.py' name='x'><lines/></class>"),
    );
    expect(entries(r)).toEqual([["a&b/A.py", 100]]);
  });
  it("自分で閉じるタグの class も読む", () => {
    expect(entries(parseCobertura(xml('<class filename="a.py" line-rate="0"/>')))).toEqual([
      ["a.py", 0],
    ]);
  });
  it("filename がない、line-rate が範囲外、hits が数でないものは、読まない", () => {
    expect(parseCobertura(xml('<class line-rate="1"/>'))).toBeNull();
    expect(parseCobertura(xml('<class filename="a.py" line-rate="1.5"/>'))).toBeNull();
    expect(parseCobertura(xml('<class filename="a.py" line-rate="x"/>'))).toBeNull();
    expect(
      parseCobertura(
        xml('<class filename="a.py"><lines><line number="1" hits="x"/></lines></class>'),
      ),
    ).toBeNull();
    // filename のない class の line は、前の class に混ぜない
    const r = parseCobertura(
      xml(
        '<class filename="a.py"><lines><line number="1" hits="1"/></lines></class><class><lines><line number="2" hits="0"/></lines></class>',
      ),
    );
    expect(entries(r)).toEqual([["a.py", 100]]);
  });
  it("Cobertura でない文字、空、クラスがない XML は null", () => {
    expect(parseCobertura("")).toBeNull();
    expect(parseCobertura("SF:a.ts\nLF:1\nLH:1\n")).toBeNull();
    expect(parseCobertura("<coverage></coverage>")).toBeNull();
    expect(parseCobertura("<html><class filename='a'/></html>")).toBeNull();
  });
  it("知らない文字参照は、そのまま出す", () => {
    const r = parseCobertura(xml('<class filename="a&foo;.py" line-rate="1"/>'));
    expect(entries(r)).toEqual([["a&foo;.py", 100]]);
    const bad = parseCobertura(xml('<class filename="a&#0;&#99999999;.py" line-rate="1"/>'));
    expect(entries(bad)).toEqual([["a&#0;&#99999999;.py", 100]]);
  });
});

describe("parseLcov", () => {
  it("SF ごとに LH / LF を出す", () => {
    const r = parseLcov(
      "TN:\nSF:src/a.ts\nLF:10\nLH:8\nend_of_record\nSF:src/b.ts\nLF:3\nLH:1\nend_of_record\n",
    );
    expect(entries(r)).toEqual([
      ["src/a.ts", 80],
      ["src/b.ts", 33.3],
    ]);
  });
  it("LF がないときは、DA を数える。CRLF も読む", () => {
    const r = parseLcov("SF:a.ts\r\nDA:1,1\r\nDA:2,0\r\nDA:3,5,abc\r\nend_of_record\r\n");
    expect(entries(r)).toEqual([["a.ts", 66.7]]);
  });
  it("同じ SF が 2 回出たら、合わせる", () => {
    const r = parseLcov("SF:a.ts\nLF:4\nLH:1\nend_of_record\nSF:a.ts\nLF:4\nLH:3\nend_of_record\n");
    expect(entries(r)).toEqual([["a.ts", 50]]);
  });
  it("行がない、LH が LF を超える、数でないものは、読まない", () => {
    expect(parseLcov("SF:a.ts\nLF:0\nLH:0\nend_of_record\n")).toBeNull();
    expect(parseLcov("SF:a.ts\nLF:1\nLH:2\nend_of_record\n")).toBeNull();
    expect(parseLcov("SF:a.ts\nLF:x\nLH:y\nend_of_record\n")).toBeNull();
    expect(parseLcov("LF:1\nLH:1\n")).toBeNull();
    expect(parseLcov("")).toBeNull();
  });
  it("end_of_record のあとの行は、前のファイルに混ぜない", () => {
    const r = parseLcov("SF:a.ts\nLF:2\nLH:2\nend_of_record\nLF:9\nLH:0\n");
    expect(entries(r)).toEqual([["a.ts", 100]]);
  });
});

describe("parseRadon", () => {
  const block = (complexity: number, extra: object = {}): object => ({
    type: "function",
    name: "f",
    complexity,
    ...extra,
  });
  it("ファイルごとに、関数とメソッドの最大を出す", () => {
    const r = parseRadon(JSON.stringify({ "a.py": [block(2), block(7)], "b.py": [block(1)] }));
    expect(entries(r)).toEqual([
      ["a.py", 7],
      ["b.py", 1],
    ]);
  });
  it("クラスは、自分の値ではなく、中のメソッドを見る", () => {
    const cls = { type: "class", name: "C", complexity: 99, methods: [block(3), block(5)] };
    expect(entries(parseRadon(JSON.stringify({ "a.py": [cls] })))).toEqual([["a.py", 5]]);
    const empty = { type: "class", complexity: 99, methods: [] };
    expect(parseRadon(JSON.stringify({ "a.py": [empty] }))).toBeNull();
    expect(parseRadon(JSON.stringify({ "a.py": [{ type: "class", complexity: 9 }] }))).toBeNull();
  });
  it("エラーのファイルや、複雑度のないものは飛ばす", () => {
    const r = parseRadon(
      JSON.stringify({ "bad.py": { error: "x" }, "a.py": [1, null, { name: "x" }, block(4)] }),
    );
    expect(entries(r)).toEqual([["a.py", 4]]);
  });
  it("JSON でない、オブジェクトでない、1 つも読めないものは null", () => {
    expect(parseRadon("not json")).toBeNull();
    expect(parseRadon("[]")).toBeNull();
    expect(parseRadon("null")).toBeNull();
    expect(parseRadon("{}")).toBeNull();
    expect(parseRadon(JSON.stringify({ "a.py": [block(Number.NaN)] }))).toBeNull();
  });
});

describe("parseEslint", () => {
  const result = (filePath: string, messages: unknown[]): object => ({ filePath, messages });
  const rule = (n: number, ruleId = "complexity"): object => ({
    ruleId,
    message: `Function 'f' has a complexity of ${String(n)}. Maximum allowed is 0.`,
  });
  it("complexity の規則のメッセージから、ファイルごとの最大を出す", () => {
    const r = parseEslint(
      JSON.stringify([
        result("/repo/src/a.ts", [rule(2), rule(9), rule(4, "no-unused-vars")]),
        result("/repo/src/b.ts", [rule(1)]),
      ]),
    );
    expect(entries(r)).toEqual([
      ["/repo/src/a.ts", 9],
      ["/repo/src/b.ts", 1],
    ]);
  });
  it("同じ filePath が複数あれば、最大", () => {
    const r = parseEslint(JSON.stringify([result("a.ts", [rule(2)]), result("a.ts", [rule(5)])]));
    expect(entries(r)).toEqual([["a.ts", 5]]);
  });
  it("形の違うものは飛ばし、1 つも読めなければ null", () => {
    expect(parseEslint("nope")).toBeNull();
    expect(parseEslint("{}")).toBeNull();
    expect(parseEslint("[]")).toBeNull();
    expect(
      parseEslint(
        JSON.stringify([1, { filePath: 1, messages: [] }, { filePath: "a", messages: 1 }]),
      ),
    ).toBeNull();
    expect(
      parseEslint(JSON.stringify([result("a.ts", [1, { ruleId: "complexity", message: "x" }])])),
    ).toBeNull();
    expect(parseEslint(JSON.stringify([result("a.ts", [{ ruleId: "complexity" }])]))).toBeNull();
  });
});

describe("parseLizard / splitCsvLine", () => {
  const row = (ccn: number, file: string): string =>
    `3,${String(ccn)},20,1,3,"f@1-3@${file}","${file}","f","f(a)",1,3`;
  it("2 番目の列(CCN)の、ファイルごとの最大を出す", () => {
    const r = parseLizard([row(2, "./a.py"), row(6, "./a.py"), row(1, "src/b.ts")].join("\n"));
    expect(entries(r)).toEqual([
      ["./a.py", 6],
      ["src/b.ts", 1],
    ]);
  });
  it("空行、列が足りない行、CCN が整数でない行、ファイルが空の行は飛ばす", () => {
    const r = parseLizard(
      [
        "",
        "1,2,3",
        "3,x,20,1,3,l,a.py,f,f,1,3",
        "3,,20,1,3,l,a.py,f,f,1,3",
        "3,2,20,1,3,l,,f,f,1,3",
        row(4, "ok.py"),
      ].join("\r\n"),
    );
    expect(entries(r)).toEqual([["ok.py", 4]]);
    expect(parseLizard("")).toBeNull();
  });
  it("引用符の中のコンマと、二重の引用符を読む", () => {
    expect(splitCsvLine('a,"b,c","d""e",')).toEqual(["a", "b,c", 'd"e', ""]);
    expect(splitCsvLine("")).toEqual([""]);
  });
});

describe("parseReport", () => {
  it("読み取りを順に試して、最初に読めたものを返す", () => {
    const text = JSON.stringify([
      { filePath: "a.ts", messages: [{ ruleId: "complexity", message: "complexity of 3" }] },
    ]);
    expect(entries(parseReport(text, [parseRadon, parseEslint]))).toEqual([["a.ts", 3]]);
    expect(parseReport("x", [parseRadon, parseEslint])).toBeNull();
    expect(parseReport(text, [])).toBeNull();
  });
});

describe("bindReport", () => {
  const values = (o: Record<string, number>): Map<string, number> => new Map(Object.entries(o));
  it("完全に一致するパスを、そのまま結びつける", () => {
    expect(entries(bindReport(values({ "src/a.py": 1 }), ["src/a.py", "src/b.py"]))).toEqual([
      ["src/a.py", 1],
    ]);
  });
  it("先頭の ./ と、バックスラッシュを、そろえる", () => {
    expect(entries(bindReport(values({ ".\\src\\a.py": 1 }), ["src/a.py"]))).toEqual([
      ["src/a.py", 1],
    ]);
    expect(entries(bindReport(values({ "./src/a.py": 2 }), ["src/a.py"]))).toEqual([
      ["src/a.py", 2],
    ]);
  });
  it("ソースのフォルダーからの相対パス(末尾の一致)を結びつける", () => {
    expect(entries(bindReport(values({ "pkg/a.py": 1 }), ["src/pkg/a.py"]))).toEqual([
      ["src/pkg/a.py", 1],
    ]);
  });
  it("絶対パス(ファイルのパスが末尾)を結びつける", () => {
    expect(entries(bindReport(values({ "/work/repo/src/a.ts": 7 }), ["src/a.ts"]))).toEqual([
      ["src/a.ts", 7],
    ]);
  });
  it("フォルダーの境でない末尾の一致は、結びつけない", () => {
    expect(bindReport(values({ "xa.py": 1 }), ["a.py"]).size).toBe(0);
    expect(bindReport(values({ "/repo/xa.ts": 1 }), ["a.ts"]).size).toBe(0);
  });
  it("末尾が複数のファイルに当たるときは、結びつけない。完全一致は、そのファイルだけ", () => {
    expect(bindReport(values({ "a.py": 1 }), ["x/a.py", "y/a.py"]).size).toBe(0);
    expect(entries(bindReport(values({ "a.py": 1 }), ["a.py", "y/a.py"]))).toEqual([["a.py", 1]]);
  });
  it("複数のレポートのパスが当たるときは、最も長く一致するものを使う", () => {
    const r = bindReport(values({ "a.py": 1, "pkg/a.py": 2, "src/pkg/a.py": 3 }), [
      "z/src/pkg/a.py",
    ]);
    expect(entries(r)).toEqual([["z/src/pkg/a.py", 3]]);
    const reversed = bindReport(values({ "src/pkg/a.py": 3, "a.py": 1 }), ["z/src/pkg/a.py"]);
    expect(entries(reversed)).toEqual([["z/src/pkg/a.py", 3]]);
    const exact = bindReport(values({ "/r/pkg/a.py": 9, "pkg/a.py": 2 }), ["pkg/a.py"]);
    expect(entries(exact)).toEqual([["pkg/a.py", 2]]);
  });
  it("一致するものがないときは、空", () => {
    expect(bindReport(values({}), ["a.py"]).size).toBe(0);
    expect(bindReport(values({ "b.py": 1 }), ["a.py"]).size).toBe(0);
  });
});
