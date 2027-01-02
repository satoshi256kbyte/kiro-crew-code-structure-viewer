import { describe, expect, it } from "vitest";
import {
  cdkSnoozeKey,
  parseSnoozed,
  serializeSnoozed,
  snooze,
  snoozeStorageKey,
  unsnooze,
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

describe("いまは気にしない(鮮度の知らせ)", () => {
  it("保存の鍵は、「使わない」とは別。対象の名前ごと", () => {
    expect(snoozeStorageKey("sample")).toBe("rsv.snoozed-freshness:sample");
    expect(snoozeStorageKey("sample")).not.toBe(storageKey("sample"));
  });
  it("cdk.out の組は `cdk:<フォルダー>`", () => {
    expect(cdkSnoozeKey("infra")).toBe("cdk:infra");
    expect(cdkSnoozeKey(".")).toBe("cdk:.");
  });
  it("保存した文字を、集まりに戻す。知らない形、壊れた文字、長すぎるもの、制御文字は捨てる", () => {
    expect(parseSnoozed(null)).toEqual(new Set());
    expect(parseSnoozed('["python:coverage","cdk:.","cdk:infra/app"]')).toEqual(
      new Set(["python:coverage", "cdk:.", "cdk:infra/app"]),
    );
    expect(parseSnoozed("nope")).toEqual(new Set());
    expect(parseSnoozed("{}")).toEqual(new Set());
    expect(
      parseSnoozed(
        JSON.stringify([
          "ruby:coverage",
          "python:nope",
          1,
          "cdk:",
          `cdk:${"a".repeat(201)}`,
          "cdk:a\nb",
        ]),
      ),
    ).toEqual(new Set());
  });
  it("保存する文字は、並びが決まっている。選ぶと足され、戻すと消える", () => {
    const set = snooze(snooze(new Set<string>(), "python:lint"), "cdk:.");
    expect(serializeSnoozed(set)).toBe('["cdk:.","python:lint"]');
    expect(serializeSnoozed(unsnooze(set, "cdk:."))).toBe('["python:lint"]');
  });
});
