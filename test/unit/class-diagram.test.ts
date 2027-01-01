import { describe, expect, it } from "vitest";
import {
  MAX_CLASSES,
  MAX_METHODS,
  buildDiagram,
  classStates,
  lookupNames,
  type Entry,
} from "../../src/core/class-diagram";
import type { ParsedClass } from "../../src/core/ports";

function cls(name: string, over: Partial<ParsedClass> = {}): ParsedClass {
  return { name, kind: "class", bases: [], uses: [], methods: [], digest: name, ...over };
}
function entry(path: string, parsed: ParsedClass, over: Partial<Entry> = {}): Entry {
  return { path, language: "python", parsed, state: "unchanged", external: false, ...over };
}

describe("classStates", () => {
  it("追加のファイル(前がない)は、すべて追加", () => {
    expect(classStates(null, [cls("A"), cls("B")]).map((c) => c.state)).toEqual(["added", "added"]);
  });
  it("削除のファイル(後がない)は、すべて削除", () => {
    expect(classStates([cls("A")], null)).toEqual([{ parsed: cls("A"), state: "deleted" }]);
  });
  it("更新のファイルは、名前で突き合わせ、追加、更新、変更なし、削除に分ける", () => {
    const before = [cls("Same"), cls("Changed", { digest: "old" }), cls("Gone")];
    const after = [cls("Same"), cls("Changed", { digest: "new" }), cls("New")];
    const states = classStates(before, after).map((c) => [c.parsed.name, c.state]);
    expect(states).toEqual([
      ["Same", "unchanged"],
      ["Changed", "modified"],
      ["New", "added"],
      ["Gone", "deleted"],
    ]);
  });
  it("後のクラスは、前の中身でなく、後の中身を持つ", () => {
    const after = cls("A", { digest: "new", methods: ["m"] });
    const [only] = classStates([cls("A", { digest: "old" })], [after]);
    expect(only?.parsed).toBe(after);
  });
  it("同じ名前が複数あっても、前の最初のものと比べる", () => {
    const before = [cls("A", { digest: "1" }), cls("A", { digest: "2" })];
    const after = [cls("A", { digest: "1" })];
    expect(classStates(before, after).map((c) => c.state)).toEqual(["unchanged"]);
  });
});

describe("buildDiagram", () => {
  it("id は、パスと名前。同じファイルの同じ名前は、2 つ目から番号を付ける", () => {
    const { classes } = buildDiagram([
      entry("a.py", cls("A")),
      entry("a.py", cls("A")),
      entry("a.py", cls("A")),
      entry("b.py", cls("A")),
    ]);
    expect(classes.map((c) => c.id)).toEqual(["a.py#A", "a.py#A#2", "a.py#A#3", "b.py#A"]);
  });
  it("箱の項目を、状態と言語つきで返す。メソッドは 20 まで、残りの数を返す", () => {
    const methods = Array.from({ length: MAX_METHODS + 3 }, (_, i) => `m${String(i)}`);
    const { classes } = buildDiagram([
      entry("a.ts", cls("I", { kind: "interface", methods }), {
        language: "typescript",
        state: "added",
      }),
    ]);
    expect(classes).toEqual([
      {
        id: "a.ts#I",
        name: "I",
        kind: "interface",
        path: "a.ts",
        language: "typescript",
        status: "added",
        methods: methods.slice(0, MAX_METHODS),
        moreMethods: 3,
      },
    ]);
  });
  it("メソッドがちょうど 20 なら、残りは 0", () => {
    const methods = Array.from({ length: MAX_METHODS }, (_, i) => `m${String(i)}`);
    const { classes } = buildDiagram([entry("a.py", cls("A", { methods }))]);
    expect(classes[0]?.methods).toHaveLength(MAX_METHODS);
    expect(classes[0]?.moreMethods).toBe(0);
  });
  it("継承と利用の線を引く。同じ組は継承だけ。自分自身には引かない", () => {
    const { relations } = buildDiagram([
      entry("a.py", cls("Child", { bases: ["Parent"], uses: ["Parent", "Helper", "Child"] })),
      entry("a.py", cls("Parent")),
      entry("a.py", cls("Helper")),
    ]);
    expect(relations).toEqual([
      { kind: "inherits", from: "a.py#Child", to: "a.py#Parent" },
      { kind: "uses", from: "a.py#Child", to: "a.py#Helper" },
    ]);
  });
  it("同じ組の線は、1 つだけ", () => {
    const { relations } = buildDiagram([
      entry("a.py", cls("A", { uses: ["B", "B"] })),
      entry("a.py", cls("B")),
    ]);
    expect(relations).toHaveLength(1);
  });
  it("同じ名前が複数あるとき、同じファイルを選び、なければ 1 つに決まるときだけつなぐ", () => {
    const { relations } = buildDiagram([
      entry("a.py", cls("User", { uses: ["Repo"] })),
      entry("a.py", cls("Repo")),
      entry("b.py", cls("Repo")),
      entry("c.py", cls("Other", { uses: ["Repo", "Solo"] })),
      entry("d.py", cls("Solo")),
    ]);
    expect(relations).toEqual([
      { kind: "uses", from: "a.py#User", to: "a.py#Repo" },
      { kind: "uses", from: "c.py#Other", to: "d.py#Solo" },
    ]);
  });
  it("削除したクラスは、追加したクラスにつながない。逆も同じ", () => {
    const { relations } = buildDiagram([
      entry("old.py", cls("Gone", { bases: ["Base"] }), { state: "deleted" }),
      entry("old.py", cls("Base"), { state: "deleted" }),
      entry("new.py", cls("Base"), { state: "added" }),
      entry("new.py", cls("Fresh", { bases: ["Base"] }), { state: "added" }),
    ]);
    expect(relations).toEqual([
      { kind: "inherits", from: "old.py#Gone", to: "old.py#Base" },
      { kind: "inherits", from: "new.py#Fresh", to: "new.py#Base" },
    ]);
  });
  it("別のファイルの、削除したものしかなくても、削除したクラスからはつなぐ", () => {
    const { relations } = buildDiagram([
      entry("a.py", cls("Gone", { uses: ["Lone"] }), { state: "deleted" }),
      entry("b.py", cls("Lone"), { state: "deleted" }),
    ]);
    expect(relations).toHaveLength(1);
  });
  it("外部のクラス(変更のないファイル)からは、線を出さない。外部のクラスへは引く", () => {
    const { relations } = buildDiagram([
      entry("a.py", cls("A", { uses: ["Ext"] })),
      entry("e.py", cls("Ext", { uses: ["A"] }), { external: true }),
    ]);
    expect(relations).toEqual([{ kind: "uses", from: "a.py#A", to: "e.py#Ext" }]);
  });
  it("クラスは 200 まで。超えたら省き、残ったクラスの間の線だけを返す", () => {
    const many = Array.from({ length: MAX_CLASSES + 5 }, (_, i) =>
      entry(
        "a.py",
        cls(`C${String(i)}`, { uses: i === 0 ? ["C1", `C${String(MAX_CLASSES + 1)}`] : [] }),
      ),
    );
    const out = buildDiagram(many);
    expect(out.classes).toHaveLength(MAX_CLASSES);
    expect(out.truncated).toBe(true);
    expect(out.relations).toEqual([{ kind: "uses", from: "a.py#C0", to: "a.py#C1" }]);
  });
  it("ちょうど 200 なら、省かない", () => {
    const list = Array.from({ length: MAX_CLASSES }, (_, i) => entry("a.py", cls(`C${String(i)}`)));
    expect(buildDiagram(list).truncated).toBe(false);
  });
});

describe("lookupNames", () => {
  it("変更のないファイルで探す名前は、まだ見つからない、大文字か ASCII 以外で始まる名前だけ。重ねない", () => {
    const entries = [
      entry(
        "a.py",
        cls("A", { bases: ["Base", "Base"], uses: ["Known", "lower", "_Hidden", "日本語", "A"] }),
      ),
      entry("a.py", cls("Known")),
      entry("e.py", cls("Ext", { uses: ["Skipped"] }), { external: true }),
    ];
    expect(lookupNames(entries)).toEqual(["Base", "日本語"]);
  });
  it("識別子の形でない名前は、渡さない", () => {
    const entries = [entry("a.py", cls("A", { uses: ["Ok$", "Bad-Name", "B c", "X.Y", "Q|R"] }))];
    expect(lookupNames(entries)).toEqual(["Ok$"]);
  });
  it("100 までに切る", () => {
    const uses = Array.from({ length: 150 }, (_, i) => `N${String(i)}`);
    expect(lookupNames([entry("a.py", cls("A", { uses }))])).toHaveLength(100);
  });
  it("同じ名前が複数のファイルにあっても、見つかったものとして扱う", () => {
    const entries = [
      entry("a.py", cls("A", { uses: ["Twin"] })),
      entry("b.py", cls("Twin")),
      entry("c.py", cls("Twin")),
    ];
    expect(lookupNames(entries)).toEqual([]);
  });
});
