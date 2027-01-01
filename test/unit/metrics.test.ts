import { describe, expect, it } from "vitest";
import {
  couplingChange,
  diffOf,
  fileCouplings,
  FILE_METRICS,
  formatDiff,
  formatValue,
  judge,
  LANGUAGES,
  levelOf,
  METRIC_IDS,
  METRICS,
  removedMark,
  REPORT_METRICS,
  shouldShowBadge,
} from "../../src/core/metrics";

describe("levelOf(目安)", () => {
  it("カバレッジは、80% 以上が良い、60% 以上 80% 未満が注意、60% 未満が悪い", () => {
    expect(levelOf("coverage", 100)).toBe("good");
    expect(levelOf("coverage", 80)).toBe("good");
    expect(levelOf("coverage", 79.9)).toBe("caution");
    expect(levelOf("coverage", 60)).toBe("caution");
    expect(levelOf("coverage", 59.9)).toBe("bad");
    expect(levelOf("coverage", 0)).toBe("bad");
  });
  it("複雑度は、1〜10 が良い、11〜20 が注意、21 以上が悪い", () => {
    expect(levelOf("complexity", 1)).toBe("good");
    expect(levelOf("complexity", 10)).toBe("good");
    expect(levelOf("complexity", 11)).toBe("caution");
    expect(levelOf("complexity", 20)).toBe("caution");
    expect(levelOf("complexity", 21)).toBe("bad");
  });
  it("結合度は、5 以下が良い、6〜9 が注意、10 以上が悪い", () => {
    expect(levelOf("coupling", 0)).toBe("good");
    expect(levelOf("coupling", 5)).toBe("good");
    expect(levelOf("coupling", 6)).toBe("caution");
    expect(levelOf("coupling", 9)).toBe("caution");
    expect(levelOf("coupling", 10)).toBe("bad");
  });
});

describe("diffOf(差)", () => {
  it("選んだブランチと基準の差を、指標の桁で丸めて返す", () => {
    expect(diffOf("coverage", 85, 60)).toBe(25);
    expect(diffOf("coverage", 85.1, 85)).toBe(0.1);
    expect(diffOf("coverage", 60, 85.1)).toBe(-25.1);
    expect(diffOf("complexity", 12, 3)).toBe(9);
    expect(diffOf("complexity", 3, 12)).toBe(-9);
  });
  it("丸めの誤差は、差に出さない", () => {
    expect(diffOf("coverage", 0.3, 0.1)).toBe(0.2);
    expect(diffOf("coverage", 50.04, 50.0)).toBe(0);
  });
  it("どちらかがないときは null", () => {
    expect(diffOf("coverage", null, 60)).toBeNull();
    expect(diffOf("coverage", 60, null)).toBeNull();
    expect(diffOf("coverage", null, null)).toBeNull();
  });
});

describe("judge(色)", () => {
  it("カバレッジが上がったら緑、下がったら赤(目安より、変化を先に見る)", () => {
    expect(judge("coverage", 50, 40)).toBe("green");
    expect(judge("coverage", 90, 95)).toBe("red");
  });
  it("複雑度と結合度は、下がったら緑、上がったら赤", () => {
    expect(judge("complexity", 3, 12)).toBe("green");
    expect(judge("complexity", 12, 3)).toBe("red");
    expect(judge("coupling", 4, 6)).toBe("green");
    expect(judge("coupling", 6, 4)).toBe("red");
  });
  it("基準と同じなら、目安で決める", () => {
    expect(judge("coverage", 85, 85)).toBe("green");
    expect(judge("coverage", 70, 70)).toBe("yellow");
    expect(judge("coverage", 10, 10)).toBe("red");
    expect(judge("complexity", 15, 15)).toBe("yellow");
  });
  it("丸めで同じになる差は、変化と見ない", () => {
    expect(judge("coverage", 70.04, 70)).toBe("yellow");
  });
  it("基準が不明なら、目安で決める", () => {
    expect(judge("coverage", 85, null)).toBe("green");
    expect(judge("coverage", 65, null)).toBe("yellow");
    expect(judge("complexity", 30, null)).toBe("red");
  });
  it("選んだブランチの数字がないときは灰色", () => {
    expect(judge("coverage", null, 80)).toBe("gray");
    expect(judge("complexity", null, null)).toBe("gray");
  });
});

describe("指標の定義", () => {
  it("指標は 6 つ。ファイルごとの指標は 5 つで、レポートを読むのは、TODO を除く 4 つ", () => {
    expect(METRIC_IDS).toEqual([
      "coverage",
      "complexity",
      "coupling",
      "duplication",
      "lint",
      "todo",
    ]);
    expect(FILE_METRICS).toEqual(["coverage", "complexity", "duplication", "lint", "todo"]);
    expect(REPORT_METRICS).toEqual(["coverage", "complexity", "duplication", "lint"]);
  });
  it("向きと目安の境が、docs/機能-指標.md のとおり", () => {
    expect(METRICS.coverage).toMatchObject({ higherIsBetter: true, good: 80, caution: 60 });
    expect(METRICS.complexity).toMatchObject({ higherIsBetter: false, good: 10, caution: 20 });
    expect(METRICS.coupling).toMatchObject({ higherIsBetter: false, good: 5, caution: 9 });
  });
  it("重複コード(docs/機能-指標の残り.md): 3% 未満が良い、5% 未満が注意、5% 以上が悪い", () => {
    expect(levelOf("duplication", 0)).toBe("good");
    expect(levelOf("duplication", 2.9)).toBe("good");
    expect(levelOf("duplication", 3)).toBe("caution");
    expect(levelOf("duplication", 4.9)).toBe("caution");
    expect(levelOf("duplication", 5)).toBe("bad");
    expect(levelOf("duplication", 100)).toBe("bad");
  });
  it("リント: 0 件が良い、1〜9 件が注意、10 件以上が悪い", () => {
    expect(levelOf("lint", 0)).toBe("good");
    expect(levelOf("lint", 1)).toBe("caution");
    expect(levelOf("lint", 9)).toBe("caution");
    expect(levelOf("lint", 10)).toBe("bad");
  });
});

describe("formatValue / formatDiff", () => {
  it("カバレッジと重複コードは % を付け、ほかは数字だけ", () => {
    expect(formatValue("duplication", 6.2)).toBe("6.2%");
    expect(formatValue("lint", 3)).toBe("3");
    expect(formatValue("todo", 0)).toBe("0");
    expect(formatValue("coverage", 85)).toBe("85%");
    expect(formatValue("coverage", 85.5)).toBe("85.5%");
    expect(formatValue("complexity", 12)).toBe("12");
    expect(formatValue("coupling", 0)).toBe("0");
  });
  it("差は、正に +、負に -、0 に ± を付け、カバレッジは pt を付ける", () => {
    expect(formatDiff("coverage", 25)).toBe("+25pt");
    expect(formatDiff("coverage", -0.5)).toBe("-0.5pt");
    expect(formatDiff("coverage", 0)).toBe("±0pt");
    expect(formatDiff("complexity", 9)).toBe("+9");
    expect(formatDiff("complexity", -3)).toBe("-3");
    expect(formatDiff("coupling", 0)).toBe("±0");
  });
  it("言語は、Python と TypeScript", () => {
    expect(LANGUAGES).toEqual(["python", "typescript"]);
  });
});

describe("couplingChange", () => {
  it("増えたら ▲、減ったら ▼、同じなら ±0。読み上げの文も返す", () => {
    expect(couplingChange(7, 5)).toEqual({ mark: "▲2", spoken: "基準より 2 増えた" });
    expect(couplingChange(2, 4)).toEqual({ mark: "▼2", spoken: "基準より 2 減った" });
    expect(couplingChange(3, 3)).toEqual({ mark: "±0", spoken: "基準と同じ" });
    expect(couplingChange(0, 1)).toEqual({ mark: "▼1", spoken: "基準より 1 減った" });
  });
  it("基準がなければ null", () => {
    expect(couplingChange(3, null)).toBeNull();
  });
});

describe("fileCouplings", () => {
  const c = (path: string, coupling: number | null, baseCoupling: number | null) => ({
    path,
    coupling,
    baseCoupling,
  });
  it("ファイルごとに、結合度の最大と、基準の結合度の最大を返す", () => {
    const out = fileCouplings([
      c("a.ts", 3, 3),
      c("a.ts", 8, null),
      c("a.ts", 5, 2),
      c("b.ts", 1, 4),
    ]);
    expect([...out]).toEqual([
      ["a.ts", { head: 8, base: 3 }],
      ["b.ts", { head: 1, base: 4 }],
    ]);
  });
  it("基準の数字があるクラスがなければ、base は null。結合度が null のクラス(外部)は入れない", () => {
    const out = fileCouplings([c("a.ts", 2, null), c("e.ts", null, null), c("z.ts", 0, 0)]);
    expect([...out]).toEqual([
      ["a.ts", { head: 2, base: null }],
      ["z.ts", { head: 0, base: 0 }],
    ]);
  });
  it("クラスがなければ空", () => {
    expect(fileCouplings([]).size).toBe(0);
  });
});

describe("重複コード、リント、TODO の色", () => {
  it("増えたら赤、減ったら緑(3 つとも、低いほど良い)", () => {
    expect(judge("duplication", 6.2, 4.8)).toBe("red");
    expect(judge("duplication", 1, 4.8)).toBe("green");
    expect(judge("lint", 3, 1)).toBe("red");
    expect(judge("lint", 0, 2)).toBe("green");
    expect(judge("todo", 3, 1)).toBe("red");
    expect(judge("todo", 1, 3)).toBe("green");
  });
  it("基準と同じか不明なら、重複コードとリントは目安で決める", () => {
    expect(judge("duplication", 6, null)).toBe("red");
    expect(judge("duplication", 4, 4)).toBe("yellow");
    expect(judge("duplication", 1, null)).toBe("green");
    expect(judge("lint", 5, null)).toBe("yellow");
    expect(judge("lint", 0, 0)).toBe("green");
  });
  it("TODO は、基準と同じか不明のとき、灰色(目安がない)", () => {
    expect(judge("todo", 3, 3)).toBe("gray");
    expect(judge("todo", 3, null)).toBe("gray");
    expect(judge("todo", null, 3)).toBe("gray");
  });
  it("差の文字は、重複コードに pt を付け、リントと TODO は数字だけ", () => {
    expect(formatDiff("duplication", 1.4)).toBe("+1.4pt");
    expect(formatDiff("duplication", -0.5)).toBe("-0.5pt");
    expect(formatDiff("lint", -2)).toBe("-2");
    expect(formatDiff("todo", 2)).toBe("+2");
  });
  it("重複コードの差は、小数第 1 位で丸める", () => {
    expect(diffOf("duplication", 6.2, 4.8)).toBe(1.4);
    expect(diffOf("duplication", 5.04, 5)).toBe(0);
  });
});

describe("shouldShowBadge(バッジを出す条件)", () => {
  it("カバレッジと複雑度は、数字があれば、いつも出す(005 のまま)", () => {
    expect(shouldShowBadge("coverage", 70, null)).toBe(true);
    expect(shouldShowBadge("complexity", 3, 3)).toBe(true);
    expect(shouldShowBadge("coverage", null, null)).toBe(true);
  });
  it("重複コード: 5% 以上か、変わったときだけ", () => {
    expect(shouldShowBadge("duplication", 5, null)).toBe(true);
    expect(shouldShowBadge("duplication", 4.9, null)).toBe(false);
    expect(shouldShowBadge("duplication", 4.9, 4.9)).toBe(false);
    expect(shouldShowBadge("duplication", 4.9, 3)).toBe(true);
    expect(shouldShowBadge("duplication", 1, 3)).toBe(true);
    expect(shouldShowBadge("duplication", 6, 6)).toBe(true);
  });
  it("リント: 1 件以上か、変わったときだけ", () => {
    expect(shouldShowBadge("lint", 0, 0)).toBe(false);
    expect(shouldShowBadge("lint", 0, null)).toBe(false);
    expect(shouldShowBadge("lint", 0, 2)).toBe(true);
    expect(shouldShowBadge("lint", 1, null)).toBe(true);
    expect(shouldShowBadge("lint", 2, 2)).toBe(true);
  });
  it("TODO: 基準があり、数が変わったときだけ", () => {
    expect(shouldShowBadge("todo", 3, 3)).toBe(false);
    expect(shouldShowBadge("todo", 3, 1)).toBe(true);
    expect(shouldShowBadge("todo", 0, 2)).toBe(true);
    expect(shouldShowBadge("todo", 3, null)).toBe(false);
  });
  it("数字がない(未取得、不明)ときは、重複コード、リント、TODO は出さない", () => {
    expect(shouldShowBadge("duplication", null, 5)).toBe(false);
    expect(shouldShowBadge("lint", null, 5)).toBe(false);
    expect(shouldShowBadge("todo", null, 5)).toBe(false);
  });
});

describe("removedMark(削除したファイルの TODO)", () => {
  it("基準の数 N を、▼N にする", () => {
    expect(removedMark(3)).toBe("▼3");
    expect(removedMark(12)).toBe("▼12");
  });
});
