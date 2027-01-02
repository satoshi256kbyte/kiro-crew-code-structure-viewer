import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { createClassParser } from "../../src/adapters/class-parser";

const parser = createClassParser();
const parse = async (path: string, source: string) => {
  const r = await parser.parse(path, source);
  if (r === null) throw new Error("unreadable");
  return r;
};

describe("languageOf", () => {
  it("拡張子で言語を決める。大文字小文字は区別しない。対応していなければ null", () => {
    expect(parser.languageOf("a/b.py")).toBe("python");
    expect(parser.languageOf("a/b.ts")).toBe("typescript");
    expect(parser.languageOf("a/b.TSX")).toBe("typescript");
    expect(parser.languageOf("b.mts")).toBe("typescript");
    expect(parser.languageOf("b.cts")).toBe("typescript");
    expect(parser.languageOf("b.go")).toBeNull();
    expect(parser.languageOf("b.js")).toBeNull();
    expect(parser.languageOf("Makefile")).toBeNull();
    expect(parser.languageOf("dir.py/readme")).toBeNull();
  });
});

describe("Python", () => {
  const source = [
    "import x",
    "",
    "@decorator",
    "class Dog(Animal, mod.Base, Generic[T], metaclass=Meta):",
    "    name: Label = None",
    "    def bark(self, other: Cat) -> Bone:",
    "        return Toy()",
    "",
    "    @staticmethod",
    "    def make(): pass",
    "",
    "    class Inner:",
    "        def deep(self): pass",
    "",
    "def helper(): return Dog()",
    "",
  ].join("\n");
  it("クラス、親、メソッド、使う名前を読む。入れ子のクラスも読む", async () => {
    const classes = await parse("a.py", source);
    const dog = classes.find((c) => c.name === "Dog");
    expect(dog).toMatchObject({
      kind: "class",
      bases: ["Animal", "Base", "Generic"],
      methods: [{ name: "bark" }, { name: "make" }],
    });
    expect(dog?.uses).toEqual(
      expect.arrayContaining(["Animal", "Base", "Label", "Cat", "Bone", "Toy"]),
    );
    expect(dog?.uses).not.toContain("Dog");
    expect(dog?.uses).not.toContain("bark");
    expect(classes.map((c) => c.name)).toEqual(["Dog", "Inner"]);
    expect(classes[1]).toMatchObject({ bases: [], methods: [{ name: "deep" }] });
  });
  it("関数だけのファイルは、クラスなし", async () => {
    expect(await parse("a.py", "def f():\n    return 1\n")).toEqual([]);
  });
  it("日本語の名前を、そのまま読む", async () => {
    const [c] = await parse("a.py", "class 犬(動物):\n    def 吠える(self): pass\n");
    expect(c).toMatchObject({ name: "犬", bases: ["動物"], methods: [{ name: "吠える" }] });
  });
  it("形が崩れていても、読めたクラスは返す。何も読めなければ null", async () => {
    const half = await parse("a.py", "class Ok:\n    pass\n\ndef broken(:\n");
    expect(half.map((c) => c.name)).toEqual(["Ok"]);
    expect(await parser.parse("a.py", "def broken(:\n  ))\n")).toBeNull();
  });
});

describe("TypeScript", () => {
  const source = [
    'import type { Store } from "./store";',
    "export interface Payable extends Base<string>, Other { pay(): void; total: number }",
    "export abstract class Order<T> extends Parent<T> implements Payable, ns.Closable {",
    "  private store: Store;",
    "  constructor(s: Store) { this.store = s; }",
    "  pay(): void { new Receipt(); }",
    "  abstract cancel(): void;",
    "}",
    "export class 注文$項目 { 合計$値(): number { return 1; } }",
    "function helper(): Order<string> { return null as never; }",
    "",
  ].join("\n");
  it("クラス、インターフェース、親と実装、メソッド、使う名前を読む", async () => {
    const classes = await parse("a.ts", source);
    expect(classes.map((c) => [c.name, c.kind])).toEqual([
      ["Payable", "interface"],
      ["Order", "class"],
      ["注文$項目", "class"],
    ]);
    expect(classes[0]).toMatchObject({ bases: ["Base", "Other"], methods: [{ name: "pay" }] });
    const order = classes[1];
    expect(order?.bases).toEqual(["Parent", "Payable", "Closable"]);
    expect(order?.methods.map((x) => x.name)).toEqual(["constructor", "pay", "cancel"]);
    expect(order?.uses).toEqual(expect.arrayContaining(["Store", "Receipt", "Parent", "Payable"]));
    expect(order?.uses).not.toContain("Order");
    expect(classes[2]).toMatchObject({ bases: [], methods: [{ name: "合計$値" }] });
  });
  it(".tsx も読む", async () => {
    const [c] = await parse(
      "a.tsx",
      "export class View extends Base { render() { return <div />; } }\n",
    );
    expect(c).toMatchObject({ name: "View", bases: ["Base"], methods: [{ name: "render" }] });
  });
  it("クラスの文字が同じなら digest は同じ。1 文字違えば変わる。ファイルの外の変更には影響されない", async () => {
    const [a] = await parse("a.ts", "class A { m() { return 1; } }\n");
    const [same] = await parse("b.ts", "const x = 1;\n\nclass A { m() { return 1; } }\n");
    const [other] = await parse("c.ts", "class A { m() { return 2; } }\n");
    expect(a?.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(same?.digest).toBe(a?.digest);
    expect(other?.digest).not.toBe(a?.digest);
  });
  it("対応していない拡張子は null", async () => {
    expect(await parser.parse("a.go", "package main\n")).toBeNull();
  });
  it("ソースの文字を、答えに含めない(名前と digest だけ)", async () => {
    const [c] = await parse("a.ts", 'class A { m() { return "SECRET-VALUE"; } }\n');
    expect(JSON.stringify(c)).not.toContain("SECRET-VALUE");
  });
  it("実行しない(文字として読むだけ)", async () => {
    const g = globalThis as { __ran?: boolean };
    await parse("a.ts", "class A { static x = (globalThis as any).__ran = true; }\n");
    await parse("a.py", "class A:\n    x = __import__('os').system('exit 1')\n");
    expect(g.__ran).toBeUndefined();
  });
  it("同時に呼んでも、混ざらない", async () => {
    const [py, ts] = await Promise.all([
      parse("a.py", "class P:\n    pass\n"),
      parse("a.ts", "class T {}\n"),
    ]);
    expect(py.map((c) => c.name)).toEqual(["P"]);
    expect(ts.map((c) => c.name)).toEqual(["T"]);
  });

  describe("メソッドの文字(digest)", () => {
    const digests = async (path: string, source: string): Promise<Map<string, string>> => {
      const [c] = await parse(path, source);
      return new Map((c?.methods ?? []).map((x) => [x.name, x.digest]));
    };
    it("Python: メソッドの文字が同じなら同じ。1 文字でも、空白でも、違えば変わる。ほかのメソッドには、影響しない", async () => {
      const a = await digests(
        "a.py",
        "class A:\n    def f(self):\n        return 1\n\n    def g(self):\n        pass\n",
      );
      const b = await digests(
        "a.py",
        "class A:\n    def g(self):\n        pass\n\n    def f(self):\n        return 1\n",
      );
      expect(b.get("f")).toBe(a.get("f"));
      expect(b.get("g")).toBe(a.get("g"));
      const c = await digests(
        "a.py",
        "class A:\n    def f(self):\n        return 2\n\n    def g(self):\n        pass\n",
      );
      expect(c.get("f")).not.toBe(a.get("f"));
      expect(c.get("g")).toBe(a.get("g"));
      const d = await digests(
        "a.py",
        "class A:\n    def f(self):\n        return  1\n\n    def g(self):\n        pass\n",
      );
      expect(d.get("f")).not.toBe(a.get("f"));
      expect(a.get("f")).toMatch(/^[0-9a-f]{64}$/);
    });
    it("Python: デコレーターの変更も、メソッドの変更", async () => {
      const a = await digests("a.py", "class A:\n    def f(self):\n        pass\n");
      const b = await digests(
        "a.py",
        "class A:\n    @staticmethod\n    def f(self):\n        pass\n",
      );
      expect(b.get("f")).not.toBe(a.get("f"));
    });
    it("TypeScript: 本体、シグネチャの変更で変わる。インターフェースのメソッドも同じ", async () => {
      const a = await digests("a.ts", "export class A {\n  f(): number {\n    return 1;\n  }\n}\n");
      const b = await digests("a.ts", "export class A {\n  f(): number {\n    return 2;\n  }\n}\n");
      const c = await digests(
        "a.ts",
        "export class A {\n  f(x: number): number {\n    return 1;\n  }\n}\n",
      );
      expect(b.get("f")).not.toBe(a.get("f"));
      expect(c.get("f")).not.toBe(a.get("f"));
      const i1 = await digests("a.ts", "export interface I { f(): void }\n");
      const i2 = await digests("a.ts", "export interface I { f(): number }\n");
      expect(i1.get("f")).not.toBe(i2.get("f"));
    });
    it("TypeScript: オーバーロードは、書かれた順に並ぶ(同じ名前が、そのまま並ぶ)", async () => {
      const [c] = await parse(
        "a.ts",
        "export class A {\n  f(x: string): void;\n  f(x: number): void;\n  f(x: any): void {}\n}\n",
      );
      expect(c?.methods.map((x) => x.name)).toEqual(["f", "f", "f"]);
      expect(new Set(c?.methods.map((x) => x.digest)).size).toBe(3);
    });
  });
});

describe("wasm を中身で渡す(1 ファイルにまとめた配布)", () => {
  const load = (path: string): Uint8Array =>
    new Uint8Array(readFileSync(createRequire(import.meta.url).resolve(path)));
  const grammars = {
    "tree-sitter-python/tree-sitter-python.wasm": load(
      "tree-sitter-python/tree-sitter-python.wasm",
    ),
    "tree-sitter-typescript/tree-sitter-typescript.wasm": load(
      "tree-sitter-typescript/tree-sitter-typescript.wasm",
    ),
  };
  const embedded = createClassParser({
    runtime: load("web-tree-sitter/web-tree-sitter.wasm"),
    grammars,
  });

  it("ファイルの場所を探さずに、Python と TypeScript を読む", async () => {
    const py = await embedded.parse("a.py", "class A(B):\n    def f(self):\n        pass\n");
    expect(py?.[0]).toMatchObject({ name: "A", bases: ["B"] });
    const ts = await embedded.parse("a.ts", "class C extends D { m(): void {} }");
    expect(ts?.[0]).toMatchObject({ name: "C", bases: ["D"] });
  });

  it("渡していない文法の言語は、読めない(null ではなく、失敗)", async () => {
    await expect(embedded.parse("a.tsx", "class C {}")).rejects.toThrow();
  });
});
