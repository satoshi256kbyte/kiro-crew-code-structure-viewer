import { describe, expect, it } from "vitest";
import { CATEGORIES, ENTRIES } from "../../src/core/keyword-catalog";
import {
  DEFAULT_CATALOG,
  EMPTY_SETTINGS,
  LIMITS,
  buildCatalog,
  checkCustom,
  countLiteral,
  readSettings,
  serializeSettings,
  validateSettings,
  type CustomKeyword,
  type KeywordSettings,
} from "../../src/core/keyword-settings";

const custom = (over: Partial<CustomKeyword> = {}): CustomKeyword => ({
  keyword: "subprocess.call",
  category: "os-command",
  language: "python",
  text: "subprocess.call",
  ...over,
});
const settings = (customs: CustomKeyword[] = [], disabled: string[] = []): KeywordSettings => ({
  disabled,
  custom: customs,
});

describe("countLiteral", () => {
  it("大文字と小文字を区別せず、重ならずに数える", () => {
    expect(countLiteral("Select select SELECT", "select")).toBe(3);
    expect(countLiteral("aaaa", "aa")).toBe(2);
    expect(countLiteral("abc", "")).toBe(0);
    expect(countLiteral("", "a")).toBe(0);
  });
  it("正規表現の記号は、ただの文字", () => {
    expect(countLiteral("a.b a-b (x) .*", ".*")).toBe(1);
    expect(countLiteral("x = subprocess.run(c)", "subprocess.run(")).toBe(1);
    expect(countLiteral("axb", "a.b")).toBe(0);
    expect(countLiteral("f(", "(")).toBe(1);
  });
  it("ロケールに依らない(ドットなしの ı は i と別)", () => {
    expect(countLiteral("TITLE", "title")).toBe(1);
    expect(countLiteral("ı", "i")).toBe(0);
    expect(countLiteral("I", "ı")).toBe(0);
  });
  it("長い繰り返しも、時間内に数える", () => {
    const started = performance.now();
    expect(countLiteral("a".repeat(1_000_000), "aa")).toBe(500_000);
    expect(countLiteral("ab".repeat(500_000), "ba")).toBe(499_999);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe("checkCustom", () => {
  it("決まりに合うものは、null", () => {
    expect(checkCustom(EMPTY_SETTINGS, custom())).toBeNull();
    expect(
      checkCustom(EMPTY_SETTINGS, custom({ category: "x:移行対象", language: "all" })),
    ).toBeNull();
  });
  it("名前と探す文字が、空(空白だけも)", () => {
    expect(checkCustom(EMPTY_SETTINGS, custom({ keyword: "" }))).toBe("empty-name");
    expect(checkCustom(EMPTY_SETTINGS, custom({ keyword: "  \t" }))).toBe("empty-name");
    expect(checkCustom(EMPTY_SETTINGS, custom({ text: "" }))).toBe("empty-text");
    expect(checkCustom(EMPTY_SETTINGS, custom({ text: "   " }))).toBe("empty-text");
  });
  it("長さの上限は、ちょうどは通り、1 つ超えると断る", () => {
    expect(checkCustom(EMPTY_SETTINGS, custom({ keyword: "a".repeat(LIMITS.nameMax) }))).toBeNull();
    expect(checkCustom(EMPTY_SETTINGS, custom({ keyword: "a".repeat(LIMITS.nameMax + 1) }))).toBe(
      "too-long-name",
    );
    expect(checkCustom(EMPTY_SETTINGS, custom({ text: "a".repeat(LIMITS.textMax) }))).toBeNull();
    expect(checkCustom(EMPTY_SETTINGS, custom({ text: "a".repeat(LIMITS.textMax + 1) }))).toBe(
      "too-long-text",
    );
    expect(
      checkCustom(EMPTY_SETTINGS, custom({ category: `x:${"あ".repeat(LIMITS.categoryMax)}` })),
    ).toBeNull();
    expect(
      checkCustom(EMPTY_SETTINGS, custom({ category: `x:${"あ".repeat(LIMITS.categoryMax + 1)}` })),
    ).toBe("bad-category");
  });
  it("文字数は、見える文字で数える(絵文字も 1 文字)", () => {
    expect(checkCustom(EMPTY_SETTINGS, custom({ text: "😀".repeat(LIMITS.textMax) }))).toBeNull();
  });
  it("改行などの制御文字は、名前にも、探す文字にも、分類の名前にも使えない", () => {
    for (const bad of ["a\nb", "a\0b", "a\tb", "a\u007fb"]) {
      expect(checkCustom(EMPTY_SETTINGS, custom({ keyword: bad }))).toBe("bad-char");
      expect(checkCustom(EMPTY_SETTINGS, custom({ text: bad }))).toBe("bad-char");
      expect(checkCustom(EMPTY_SETTINGS, custom({ category: `x:${bad}` }))).toBe("bad-char");
    }
  });
  it("分類は、標準の名前か、x: で始まる空でない名前", () => {
    expect(checkCustom(EMPTY_SETTINGS, custom({ category: "nope" }))).toBe("bad-category");
    expect(checkCustom(EMPTY_SETTINGS, custom({ category: "x:" }))).toBe("bad-category");
    expect(checkCustom(EMPTY_SETTINGS, custom({ category: "x:  " }))).toBe("bad-category");
    for (const c of CATEGORIES) {
      expect(checkCustom(EMPTY_SETTINGS, custom({ category: c }))).toBeNull();
    }
  });
  it("言語は、all、python、typescript だけ", () => {
    expect(checkCustom(EMPTY_SETTINGS, { ...custom(), language: "go" })).toBe("bad-shape");
  });
  it("形が違うものは、bad-shape", () => {
    for (const bad of [null, 1, "x", [], { keyword: 1 }, { ...custom(), extra: 1 }]) {
      expect(checkCustom(EMPTY_SETTINGS, bad)).toBe("bad-shape");
    }
    expect(
      checkCustom(EMPTY_SETTINGS, { keyword: "a", category: "os-command", language: "all" }),
    ).toBe("bad-shape");
  });
  it("名前は、標準のキーワードとも、足したものとも、重ならない(大文字・小文字も区別しない)", () => {
    expect(checkCustom(EMPTY_SETTINGS, custom({ keyword: "subprocess" }))).toBe("duplicate-name");
    expect(checkCustom(EMPTY_SETTINGS, custom({ keyword: "EVAL" }))).toBe("duplicate-name");
    const one = settings([custom()]);
    expect(checkCustom(one, custom({ keyword: "Subprocess.Call", text: "other" }))).toBe(
      "duplicate-name",
    );
  });
  it("探す文字は、言語が重なるものと、重ならない(大文字・小文字も区別しない)", () => {
    const one = settings([custom()]);
    expect(checkCustom(one, custom({ keyword: "b", text: "SUBPROCESS.CALL" }))).toBe(
      "duplicate-text",
    );
    expect(checkCustom(one, custom({ keyword: "b", language: "typescript" }))).toBeNull();
    expect(checkCustom(one, custom({ keyword: "b", language: "all" }))).toBe("duplicate-text");
    const all = settings([custom({ language: "all" })]);
    expect(checkCustom(all, custom({ keyword: "b", language: "python" }))).toBe("duplicate-text");
  });
  it("足せるのは 50 件まで", () => {
    const many = settings(
      Array.from({ length: LIMITS.customMax }, (_, i) =>
        custom({ keyword: `k${String(i)}`, text: `t${String(i)}` }),
      ),
    );
    expect(checkCustom(many, custom({ keyword: "more", text: "more" }))).toBe("too-many");
    const fewer = settings(many.custom.slice(1));
    expect(checkCustom(fewer, custom({ keyword: "more", text: "more" }))).toBeNull();
  });
});

describe("validateSettings", () => {
  it("空の本文({})と、省いた項目は、編集なし", () => {
    expect(validateSettings({})).toEqual({ ok: true, value: EMPTY_SETTINGS });
    expect(validateSettings({ disabled: [] })).toEqual({ ok: true, value: EMPTY_SETTINGS });
  });
  it("外すものと足すものを受ける", () => {
    const value = settings([custom()], ["subprocess"]);
    expect(validateSettings(value)).toEqual({ ok: true, value });
  });
  it("オブジェクトでないもの、知らない項目は、bad-shape", () => {
    for (const bad of [null, 1, "x", [], { other: 1 }, { disabled: "x" }, { custom: {} }]) {
      expect(validateSettings(bad)).toEqual({ ok: false, error: "bad-shape" });
    }
  });
  it("外すものは、標準の名前だけ。重なりは断る", () => {
    expect(validateSettings({ disabled: ["nope"] })).toEqual({
      ok: false,
      error: "unknown-keyword",
    });
    expect(validateSettings({ disabled: [1] })).toEqual({ ok: false, error: "bad-shape" });
    expect(validateSettings({ disabled: ["eval", "eval"] })).toEqual({
      ok: false,
      error: "unknown-keyword",
    });
    expect(validateSettings({ disabled: ENTRIES.map((e) => e.id) })).toMatchObject({ ok: true });
  });
  it("足すものは、先に出たものとの重なりも確かめる", () => {
    const dup = settings([custom(), custom()]);
    expect(validateSettings(dup)).toEqual({ ok: false, error: "duplicate-name" });
    expect(validateSettings(settings([custom({ text: "" })]))).toEqual({
      ok: false,
      error: "empty-text",
    });
  });
  it("足すものが 51 件なら、断る", () => {
    const many = Array.from({ length: LIMITS.customMax + 1 }, (_, i) =>
      custom({ keyword: `k${String(i)}`, text: `t${String(i)}` }),
    );
    expect(validateSettings(settings(many))).toEqual({ ok: false, error: "too-many" });
    expect(validateSettings(settings(many.slice(1)))).toMatchObject({ ok: true });
  });
});

describe("readSettings と serializeSettings", () => {
  it("ないときと、壊れた値は、編集なし", () => {
    for (const raw of [null, "", "not json", "[]", "1", '"x"', "null", "{"]) {
      expect(readSettings(raw)).toEqual(EMPTY_SETTINGS);
    }
  });
  it("決まりに合う項目だけを読み、合わない項目は捨てる", () => {
    const raw = JSON.stringify({
      disabled: ["eval", "nope", 3, "eval"],
      custom: [custom(), custom({ keyword: "" }), custom({ keyword: "other", text: "x" }), 7],
    });
    expect(readSettings(raw)).toEqual({
      disabled: ["eval"],
      custom: [custom(), custom({ keyword: "other", text: "x" })],
    });
  });
  it("重なるものは、先のものだけを残し、51 件目以降は捨てる", () => {
    const many = Array.from({ length: LIMITS.customMax + 5 }, (_, i) =>
      custom({ keyword: `k${String(i)}`, text: `t${String(i)}` }),
    );
    const read = readSettings(JSON.stringify({ custom: [custom(), custom(), ...many] }));
    expect(read.custom).toHaveLength(LIMITS.customMax);
    expect(read.custom[0]).toEqual(custom());
    expect(read.custom[1]?.keyword).toBe("k0");
  });
  it("編集がなければ null(鍵を消す)。あれば、読み戻せる文字", () => {
    expect(serializeSettings(EMPTY_SETTINGS)).toBeNull();
    const value = settings([custom()], ["eval"]);
    const text = serializeSettings(value);
    expect(text).not.toBeNull();
    expect(readSettings(text)).toEqual(value);
  });
});

describe("buildCatalog", () => {
  it("編集なしは、標準の一覧のとおり(名前と分類の並び)", () => {
    expect(DEFAULT_CATALOG.entries.map((e) => e.id)).toEqual(ENTRIES.map((e) => e.id));
    expect(DEFAULT_CATALOG.categories).toEqual([...CATEGORIES]);
    expect(DEFAULT_CATALOG.rank.get("eval")).toBe(0);
  });
  it("外したものは、一覧にない。分類は、なくならない", () => {
    const c = buildCatalog(settings([], ["eval", "exec", "new Function", "vm.run", "__import__"]));
    expect(c.entries.some((e) => e.category === "dynamic-exec")).toBe(false);
    expect(c.categories).toEqual([...CATEGORIES]);
    expect(c.rank.get("subprocess")).toBe(0);
  });
  it("足したものは、同じ分類の、標準のあとに、足した順で並ぶ", () => {
    const c = buildCatalog(
      settings([custom({ keyword: "b", text: "b" }), custom({ keyword: "a", text: "a" })]),
    );
    const ids = c.entries.filter((e) => e.category === "os-command").map((e) => e.id);
    expect(ids).toEqual(["subprocess", "os.system", "child_process", "execSync", "b", "a"]);
  });
  it("自分の分類は、標準の分類のあとに、最初に出た順で並ぶ", () => {
    const c = buildCatalog(
      settings([
        custom({ keyword: "a", text: "a", category: "x:二番" }),
        custom({ keyword: "b", text: "b", category: "x:一番" }),
        custom({ keyword: "c", text: "c", category: "x:二番" }),
      ]),
    );
    expect(c.categories).toEqual([...CATEGORIES, "x:二番", "x:一番"]);
    expect(c.entries.slice(-3).map((e) => e.id)).toEqual(["a", "c", "b"]);
    expect(c.categoryOf.get("a")).toBe("x:二番");
    expect(c.rank.get("a")).toBe(c.entries.length - 3);
  });
  it("言語ごとの探し方: all は両方、python は Python だけ。文字は、小文字にしてある", () => {
    const c = buildCatalog(
      settings([
        custom({ keyword: "both", text: "Ab.C", language: "all" }),
        custom({ keyword: "py", text: "Xy", language: "python" }),
      ]),
    );
    const both = c.entries.find((e) => e.id === "both");
    expect(both?.matchers).toEqual({ python: "ab.c", typescript: "ab.c" });
    expect(c.entries.find((e) => e.id === "py")?.matchers).toEqual({ python: "xy" });
  });
});
