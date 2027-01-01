import { describe, expect, it } from "vitest";
import {
  MAX_CLASSES,
  MAX_METHODS,
  baseCouplings,
  buildDiagram,
  classStates,
  diffMethods,
  lookupNames,
  type Entry,
} from "../../src/core/class-diagram";
import type { ParsedClass, ParsedMethod } from "../../src/core/ports";

const m = (name: string, digest: string = name): ParsedMethod => ({ name, digest });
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
    expect(classStates([cls("A")], null)).toEqual([
      { parsed: cls("A"), before: null, state: "deleted" },
    ]);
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
    const after = cls("A", { digest: "new", methods: [m("m")] });
    const [only] = classStates([cls("A", { digest: "old" })], [after]);
    expect(only?.parsed).toBe(after);
  });
  it("突き合わせたクラスは、前の中身(before)も持つ。追加と削除は持たない", () => {
    const old = cls("A", { digest: "old" });
    const out = classStates([old, cls("Gone")], [cls("A", { digest: "new" }), cls("New")]);
    expect(out.map((c) => c.before)).toEqual([old, null, null]);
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
    const methods = Array.from({ length: MAX_METHODS + 3 }, (_, i) => m(`m${String(i)}`));
    const plain = (x: ParsedMethod) => ({ name: x.name, status: "unchanged" });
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
        methods: methods.slice(0, MAX_METHODS).map(plain),
        moreMethods: 3,
        coupling: 0,
        baseCoupling: null,
      },
    ]);
  });
  it("メソッドがちょうど 20 なら、残りは 0", () => {
    const methods = Array.from({ length: MAX_METHODS }, (_, i) => m(`m${String(i)}`));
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

describe("buildDiagram の結合度", () => {
  const couplings = (list: Entry[]): Record<string, number | null> =>
    Object.fromEntries(buildDiagram(list).classes.map((c) => [c.name, c.coupling]));

  it("そのクラスから出る線の、重ならない相手の数", () => {
    const out = couplings([
      entry("a.py", cls("A", { bases: ["B"], uses: ["B", "C", "D"] })),
      entry("a.py", cls("B")),
      entry("a.py", cls("C")),
      entry("a.py", cls("D")),
    ]);
    expect(out).toEqual({ A: 3, B: 0, C: 0, D: 0 });
  });
  it("自分自身と、決まらない名前と、同じ相手への 2 回目は、数えない", () => {
    const out = couplings([
      entry("a.py", cls("A", { uses: ["A", "Unknown", "B", "B"] })),
      entry("a.py", cls("B")),
    ]);
    expect(out["A"]).toBe(1);
  });
  it("同じ名前が複数あるとき、線が決まる相手だけを数える", () => {
    const out = couplings([
      entry("a.py", cls("User", { uses: ["Repo"] })),
      entry("b.py", cls("Repo")),
      entry("c.py", cls("Repo")),
      entry("d.py", cls("Other", { uses: ["Repo"] })),
    ]);
    expect(out["User"]).toBe(0);
    expect(out["Other"]).toBe(0);
  });
  it("変更のないファイルから足したクラス(外部)は null。外部のクラスへの線は、数える", () => {
    const out = couplings([
      entry("a.py", cls("A", { uses: ["Ext"] })),
      entry("e.py", cls("Ext", { uses: ["A"] }), { external: true }),
    ]);
    expect(out).toEqual({ A: 1, Ext: null });
  });
  it("200 を超えて省いたクラスへの線も、数える", () => {
    const many = Array.from({ length: MAX_CLASSES + 5 }, (_, i) =>
      entry(
        "a.py",
        cls(`C${String(i)}`, { uses: i === 0 ? ["C1", `C${String(MAX_CLASSES + 1)}`] : [] }),
      ),
    );
    const out = buildDiagram(many);
    expect(out.classes[0]?.coupling).toBe(2);
    expect(out.relations).toHaveLength(1);
  });
  it("削除したクラスは、追加したクラスを数えない", () => {
    const out = buildDiagram([
      entry("old.py", cls("Gone", { uses: ["Base"] }), { state: "deleted" }),
      entry("new.py", cls("Base"), { state: "added" }),
    ]);
    expect(out.classes[0]?.coupling).toBe(0);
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

const marks = (list: readonly { name: string; status: string }[]): string[] =>
  list.map((x) => `${x.status}:${x.name}`);

describe("diffMethods", () => {
  it("前にだけあれば削除、後にだけあれば追加、文字が違えば更新、同じなら変更なし", () => {
    const before = [m("keep"), m("edit", "1"), m("gone")];
    const after = [m("keep"), m("edit", "2"), m("fresh")];
    expect(marks(diffMethods(before, after))).toEqual([
      "modified:edit",
      "added:fresh",
      "deleted:gone",
      "unchanged:keep",
    ]);
  });
  it("名前を変えたものは、元が削除、新しい名前が追加", () => {
    expect(marks(diffMethods([m("old", "x")], [m("new", "x")]))).toEqual([
      "added:new",
      "deleted:old",
    ]);
  });
  it("場所だけが変わり、文字が同じなら、変更なし(後の書かれた順)", () => {
    expect(marks(diffMethods([m("a"), m("b")], [m("b"), m("a")]))).toEqual([
      "unchanged:b",
      "unchanged:a",
    ]);
  });
  it("追加と更新は後の書かれた順、削除は前の書かれた順、変更なしは最後", () => {
    const before = [m("d1"), m("u", "1"), m("d2"), m("s")];
    const after = [m("s"), m("a1"), m("u", "2"), m("a2")];
    expect(marks(diffMethods(before, after))).toEqual([
      "added:a1",
      "modified:u",
      "added:a2",
      "deleted:d1",
      "deleted:d2",
      "unchanged:s",
    ]);
  });
  it("同じ名前が複数あるときは、書かれた順の、同じ番目どうしを突き合わせる", () => {
    const before = [m("f", "1"), m("f", "2")];
    expect(marks(diffMethods(before, [m("f", "1"), m("f", "3")]))).toEqual([
      "modified:f",
      "unchanged:f",
    ]);
    expect(marks(diffMethods(before, [m("f", "1")]))).toEqual(["deleted:f", "unchanged:f"]);
    expect(marks(diffMethods([m("f", "1")], before))).toEqual(["added:f", "unchanged:f"]);
  });
  it("前も後もなければ、空", () => {
    expect(diffMethods([], [])).toEqual([]);
  });
});

describe("buildDiagram のメソッドの印", () => {
  const before = cls("A", { methods: [m("keep"), m("edit", "1"), m("gone")], digest: "1" });
  const after = cls("A", { methods: [m("keep"), m("edit", "2"), m("fresh")], digest: "2" });

  it("更新のクラスだけ、前と後を突き合わせた印が付く", () => {
    const { classes } = buildDiagram([entry("a.py", after, { state: "modified", before })]);
    expect(marks(classes[0]?.methods ?? [])).toEqual([
      "modified:edit",
      "added:fresh",
      "deleted:gone",
      "unchanged:keep",
    ]);
    expect(classes[0]?.moreMethods).toBe(0);
  });
  it("追加、削除、変更なしのクラスは、すべて変更なし(書かれた順)", () => {
    for (const state of ["added", "deleted", "unchanged"] as const) {
      const { classes } = buildDiagram([entry("a.py", after, { state, before })]);
      expect(marks(classes[0]?.methods ?? [])).toEqual([
        "unchanged:keep",
        "unchanged:edit",
        "unchanged:fresh",
      ]);
    }
  });
  it("更新のクラスに前がなければ、すべて変更なし", () => {
    const { classes } = buildDiagram([entry("a.py", after, { state: "modified" })]);
    expect(classes[0]?.methods.every((x) => x.status === "unchanged")).toBe(true);
  });
  it("メソッドの外だけが変わったクラスは、印が付かない", () => {
    const same = [m("a"), m("b")];
    const { classes } = buildDiagram([
      entry("a.py", cls("A", { methods: same, digest: "2" }), {
        state: "modified",
        before: cls("A", { methods: same, digest: "1" }),
      }),
    ]);
    expect(marks(classes[0]?.methods ?? [])).toEqual(["unchanged:a", "unchanged:b"]);
  });
  it("20 を超えるとき、変更したメソッドを先に残し、削除も残りの数に入る", () => {
    const base = Array.from({ length: MAX_METHODS + 2 }, (_, i) => m(`m${String(i)}`));
    const changed = [
      ...base.slice(0, MAX_METHODS),
      m(`m${String(MAX_METHODS)}`, "new"),
      m(`m${String(MAX_METHODS + 1)}`, "new"),
    ];
    const { classes } = buildDiagram([
      entry("a.py", cls("A", { methods: changed, digest: "2" }), {
        state: "modified",
        before: cls("A", { methods: [...base, m("dropped")], digest: "1" }),
      }),
    ]);
    const shown = marks(classes[0]?.methods ?? []);
    expect(shown).toHaveLength(MAX_METHODS);
    expect(shown.slice(0, 3)).toEqual([
      `modified:m${String(MAX_METHODS)}`,
      `modified:m${String(MAX_METHODS + 1)}`,
      "deleted:dropped",
    ]);
    expect(shown[3]).toBe("unchanged:m0");
    expect(classes[0]?.moreMethods).toBe(MAX_METHODS + 3 - MAX_METHODS);
  });
});

describe("基準の結合度", () => {
  const head = (list: Entry[], base: Entry[]): Record<string, number | null> =>
    Object.fromEntries(buildDiagram(list, base).classes.map((c) => [c.id, c.baseCoupling]));

  it("基準の集まりの、同じ id のクラスの結合度を返す。外部は、表に入れない", () => {
    const table = baseCouplings([
      entry("a.py", cls("A", { uses: ["B", "E"] })),
      entry("a.py", cls("B")),
      entry("e.py", cls("E", { uses: ["A"] }), { external: true }),
    ]);
    expect([...table]).toEqual([
      ["a.py#A", 2],
      ["a.py#B", 0],
    ]);
  });
  it("基準の集まりが空なら、表も空", () => {
    expect(baseCouplings([]).size).toBe(0);
  });
  it("更新と変更なしのクラスは、基準の結合度を持つ。基準にないものは null", () => {
    const out = head(
      [
        entry("a.py", cls("A", { uses: ["B", "C"] }), { state: "modified" }),
        entry("a.py", cls("B"), { state: "unchanged" }),
        entry("a.py", cls("C"), { state: "unchanged" }),
        entry("a.py", cls("D", { uses: ["B"] }), { state: "unchanged" }),
      ],
      [entry("a.py", cls("A", { uses: ["B"] })), entry("a.py", cls("B")), entry("a.py", cls("C"))],
    );
    expect(out).toEqual({ "a.py#A": 1, "a.py#B": 0, "a.py#C": 0, "a.py#D": null });
  });
  it("追加、削除、外部のクラスは、基準の結合度が null", () => {
    const out = head(
      [
        entry("new.py", cls("N"), { state: "added" }),
        entry("old.py", cls("O", { uses: ["X"] }), { state: "deleted" }),
        entry("e.py", cls("E"), { external: true }),
      ],
      [entry("new.py", cls("N", { uses: ["X"] })), entry("old.py", cls("O", { uses: ["X"] }))],
    );
    expect(out).toEqual({ "new.py#N": null, "old.py#O": null, "e.py#E": null });
  });
  it("ファイルか名前が違うクラスは、別のクラス。同じ名前が複数あるときは、番号の同じもの同士", () => {
    const out = head(
      [
        entry("b.py", cls("A", { uses: ["X"] })),
        entry("c.py", cls("A", { uses: ["X", "Y"] })),
        entry("c.py", cls("A", { uses: ["X", "Y", "Z"] })),
        entry("c.py", cls("X")),
        entry("c.py", cls("Y")),
        entry("c.py", cls("Z")),
      ],
      [
        entry("a.py", cls("A", { uses: ["X"] })),
        entry("c.py", cls("A", { uses: ["X"] })),
        entry("c.py", cls("A", { uses: ["X", "Y"] })),
        entry("c.py", cls("X")),
        entry("c.py", cls("Y")),
      ],
    );
    expect(out["b.py#A"]).toBeNull();
    expect(out["c.py#A"]).toBe(1);
    expect(out["c.py#A#2"]).toBe(2);
  });
  it("基準の集まりを渡しても、coupling、線、省きは変わらない", () => {
    const list = [
      entry("a.py", cls("A", { uses: ["B"] })),
      entry("a.py", cls("B")),
      entry("e.py", cls("Ext"), { external: true }),
    ];
    const without = buildDiagram(list);
    const withBase = buildDiagram(list, [entry("a.py", cls("A", { uses: ["B", "B2"] }))]);
    expect(withBase.relations).toEqual(without.relations);
    expect(withBase.truncated).toBe(without.truncated);
    expect(withBase.classes.map((c) => c.coupling)).toEqual(without.classes.map((c) => c.coupling));
  });
  it("基準の結合度は、200 を超えて省くクラスへの線も数える。省いたクラスにも表はある", () => {
    const base = Array.from({ length: MAX_CLASSES + 5 }, (_, i) =>
      entry("a.py", cls(`C${String(i)}`, { uses: i === 0 ? [`C${String(MAX_CLASSES + 1)}`] : [] })),
    );
    expect(baseCouplings(base).get("a.py#C0")).toBe(1);
    expect(baseCouplings(base).size).toBe(MAX_CLASSES + 5);
  });
});
