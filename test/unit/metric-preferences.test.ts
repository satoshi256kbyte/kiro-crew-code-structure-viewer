import { describe, expect, it } from "vitest";
import {
  hiddenKey,
  hide,
  parseHidden,
  serializeHidden,
  show,
  storageKey,
} from "../../src/core/metric-preferences";

describe("metric-preferences", () => {
  it("保存の鍵に、対象の名前を含める", () => {
    expect(storageKey("sample")).toBe("rsv.hidden-metrics:sample");
    expect(storageKey("日本語 repo")).toBe("rsv.hidden-metrics:日本語 repo");
  });
  it("言語と指標の組を、`<言語>:<指標>` にする", () => {
    expect(hiddenKey("typescript", "complexity")).toBe("typescript:complexity");
    expect(hiddenKey("python", "coverage")).toBe("python:coverage");
  });
  it("保存した文字を、集まりに戻す。ないときは空", () => {
    expect(parseHidden(null)).toEqual(new Set());
    expect(parseHidden('["typescript:complexity","python:coverage"]')).toEqual(
      new Set(["typescript:complexity", "python:coverage"]),
    );
  });
  it("壊れた文字、配列でないもの、知らない言語や指標、文字でない要素は、読み捨てる", () => {
    expect(parseHidden("not json")).toEqual(new Set());
    expect(parseHidden("{}")).toEqual(new Set());
    expect(parseHidden('"python:coverage"')).toEqual(new Set());
    expect(
      parseHidden('["ruby:coverage","python:todo","python:coverage",1,null,"python:coverage:x"]'),
    ).toEqual(new Set(["python:coverage"]));
  });
  it("隠す、戻すは、元の集まりを変えずに、新しい集まりを返す", () => {
    const empty = new Set<string>();
    const one = hide(empty, "python:coverage");
    expect(one).toEqual(new Set(["python:coverage"]));
    expect(empty.size).toBe(0);
    expect(hide(one, "python:coverage")).toEqual(one);
    const back = show(one, "python:coverage");
    expect(back.size).toBe(0);
    expect(one.size).toBe(1);
    expect(show(one, "typescript:coverage")).toEqual(one);
  });
  it("保存する文字は、並びが決まった JSON の配列で、読み戻せる", () => {
    const set = new Set(["typescript:complexity", "python:coverage"]);
    expect(serializeHidden(set)).toBe('["python:coverage","typescript:complexity"]');
    expect(parseHidden(serializeHidden(set))).toEqual(set);
    expect(serializeHidden(new Set())).toBe("[]");
  });
});
