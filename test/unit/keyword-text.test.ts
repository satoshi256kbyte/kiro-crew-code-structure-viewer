import { describe, expect, it } from "vitest";
import { CATEGORIES } from "../../src/core/keyword-catalog";
import { categoryLabel, explainKeyword } from "../../src/web/keyword-text";

const initial: readonly string[] = CATEGORIES;

describe("categoryLabel", () => {
  it("標準の分類は、日本語の名前。自分の分類は、名前のまま", () => {
    expect(categoryLabel("dynamic-exec")).toBe("動的な実行");
    expect(categoryLabel("x:移行対象")).toBe("移行対象");
    expect(categoryLabel("from-the-future")).toBe("from-the-future");
  });
});

describe("explainKeyword", () => {
  it("分類の名前、決めた順の位置、理由、断りを出す", () => {
    const text = explainKeyword("dynamic-exec", initial);
    expect(text).toContain("動的な実行(危険度 1/12)");
    expect(text).toContain("外から来た文字が混ざると");
    expect(text).toContain("コメントや文字列の中の当たりも数えます");
  });
  it("利用者が順を変えたら、その位置を出す", () => {
    const order = ["crypto", ...initial.filter((c) => c !== "crypto")];
    expect(explainKeyword("crypto", order)).toContain("暗号・乱数(危険度 1/12)");
    expect(explainKeyword("dynamic-exec", order)).toContain("動的な実行(危険度 2/12)");
  });
  it("自分の分類は、自分で足した分類であることと、全体の数を出す", () => {
    const order = [...initial, "x:移行対象"];
    const text = explainKeyword("x:移行対象", order);
    expect(text).toContain("移行対象(危険度 13/13)");
    expect(text).toContain("自分で足した分類");
    expect(text).toContain("コメントや文字列の中の当たりも数えます");
  });
  it("知らない分類は、断りだけ", () => {
    expect(explainKeyword("from-the-future", initial)).toContain("コメントや文字列の中");
  });
  it("12 の分類のすべてに、説明がある", () => {
    for (const c of initial) {
      expect(explainKeyword(c, initial).length).toBeGreaterThan(40);
    }
  });
});
