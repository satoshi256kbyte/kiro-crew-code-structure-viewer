import { describe, expect, it } from "vitest";
import {
  ROW_CAP,
  SUMMARY_CAP,
  combineCounts,
  countKeywords,
  formatChange,
  pickTop,
  sumCounts,
  toneOf,
  type KeywordCount,
} from "../../src/core/keywords";
import { buildCatalog } from "../../src/core/keyword-settings";

const kc = (keyword: string, category: string, head: number, base: number): KeywordCount => ({
  keyword,
  category,
  head,
  base,
});

describe("countKeywords", () => {
  it("出てきた数を、名前ごとに数える", () => {
    const counts = countKeywords("python", "import subprocess\nsubprocess.run(x)\neval(y)\n");
    expect(counts.get("subprocess")).toBe(2);
    expect(counts.get("eval")).toBe(1);
    expect(counts.size).toBe(2);
  });
  it("当たらないものは、含めない", () => {
    expect(countKeywords("python", "print(1)").size).toBe(0);
    expect(countKeywords("typescript", "").size).toBe(0);
  });
  it("同じ正規表現を続けて使っても、数が変わらない", () => {
    const text = "eval(a); eval(b);";
    expect(countKeywords("typescript", text).get("eval")).toBe(2);
    expect(countKeywords("typescript", text).get("eval")).toBe(2);
  });
  it("同じ場所が、複数のキーワードに数えられることがある", () => {
    const counts = countKeywords("python", "except:\n    pass\n");
    expect(counts.get("except: pass")).toBe(1);
    expect(counts.get("except:")).toBe(1);
  });
  it("悪意のある長い入力も、時間内に終わる", () => {
    const started = performance.now();
    const inputs = [
      "a".repeat(1_000_000),
      "secret".repeat(170_000),
      "password=".repeat(110_000),
      `SELECT ${"x ".repeat(400_000)}`,
      "catch ".repeat(160_000),
      `except ${":".repeat(900_000)}`,
      " ".repeat(1_000_000),
      "(".repeat(1_000_000),
    ];
    for (const text of inputs) {
      countKeywords("python", text);
      countKeywords("typescript", text);
    }
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

describe("combineCounts", () => {
  it("危険度の順に、どちらかが 1 以上のものだけを返す", () => {
    const head = new Map([
      ["catch", 2],
      ["eval", 1],
    ]);
    const base = new Map([
      ["catch", 2],
      ["subprocess", 4],
    ]);
    expect(combineCounts(head, base)).toEqual([
      kc("eval", "dynamic-exec", 1, 0),
      kc("subprocess", "os-command", 0, 4),
      kc("catch", "exception", 2, 2),
    ]);
  });
  it("どちらもなければ、空", () => {
    expect(combineCounts(new Map(), new Map())).toEqual([]);
  });
});

describe("sumCounts", () => {
  it("名前ごとに合計し、危険度の順に並べる", () => {
    const a = [kc("eval", "dynamic-exec", 1, 0), kc("catch", "exception", 1, 1)];
    const b = [kc("eval", "dynamic-exec", 2, 3), kc("md5", "crypto", 1, 0)];
    expect(sumCounts([a, b])).toEqual([
      kc("eval", "dynamic-exec", 3, 3),
      kc("md5", "crypto", 1, 0),
      kc("catch", "exception", 1, 1),
    ]);
  });
  it("空は、空", () => {
    expect(sumCounts([])).toEqual([]);
    expect(sumCounts([[], []])).toEqual([]);
  });
});

describe("toneOf と formatChange", () => {
  it("増えたら赤、減ったら緑、同じなら灰色", () => {
    expect(toneOf(3, 2)).toBe("red");
    expect(toneOf(0, 2)).toBe("green");
    expect(toneOf(2, 2)).toBe("gray");
  });
  it("増減の文字", () => {
    expect(formatChange(3, 2)).toBe("▲1");
    expect(formatChange(0, 2)).toBe("▼2");
    expect(formatChange(2, 2)).toBe("±0");
    expect(formatChange(5, 0)).toBe("▲5");
  });
});

describe("pickTop", () => {
  it("上限までを、並びのまま返し、省いた数を返す", () => {
    expect(pickTop([1, 2, 3, 4, 5], 3)).toEqual({ shown: [1, 2, 3], omitted: 2 });
  });
  it("上限以下なら、省かない", () => {
    expect(pickTop([1, 2, 3], 3)).toEqual({ shown: [1, 2, 3], omitted: 0 });
    expect(pickTop([], 3)).toEqual({ shown: [], omitted: 0 });
  });
  it("上限は、行が 3、まとめが 5", () => {
    expect(ROW_CAP).toBe(3);
    expect(SUMMARY_CAP).toBe(5);
  });
});

describe("大文字と小文字の区別、編集した一覧", () => {
  const settings = {
    disabled: ["eval"],
    custom: [
      {
        keyword: "print",
        category: "x:自分",
        language: "python" as const,
        text: "PRINT(",
      },
    ],
  };
  const catalog = buildCatalog(settings);
  it("標準のキーワードは、大文字・小文字が混ざっても、同じに数える", () => {
    const counts = countKeywords(
      "python",
      "Eval(a)\nEVAL(b)\neval(c)\nselect a from t\nSELECT b FROM u",
    );
    expect(counts.get("eval")).toBe(3);
    expect(counts.get("SELECT")).toBe(2);
  });
  it("外したキーワードは、数えない。足したキーワードは、文字どおり、大文字・小文字を区別せずに数える", () => {
    const counts = countKeywords("python", "eval(a)\nprint(1)\nPrint(2)\nprint (3)", catalog);
    expect(counts.get("eval")).toBeUndefined();
    expect(counts.get("print")).toBe(2);
  });
  it("足したキーワードは、言語が合うときだけ数える", () => {
    expect(countKeywords("typescript", "print(1)", catalog).size).toBe(0);
  });
  it("combineCounts と sumCounts は、編集した一覧の順と分類を使う", () => {
    const head = new Map([
      ["print", 1],
      ["subprocess", 2],
    ]);
    const combined = combineCounts(head, new Map([["print", 3]]), catalog);
    expect(combined).toEqual([
      { keyword: "subprocess", category: "os-command", head: 2, base: 0 },
      { keyword: "print", category: "x:自分", head: 1, base: 3 },
    ]);
    expect(
      sumCounts([combined, combined], catalog).map((c) => [c.keyword, c.head, c.base]),
    ).toEqual([
      ["subprocess", 4, 0],
      ["print", 2, 6],
    ]);
  });
  it("標準の一覧で数えるときは、足したキーワードを知らない", () => {
    expect(countKeywords("python", "print(1)").size).toBe(0);
  });
});
