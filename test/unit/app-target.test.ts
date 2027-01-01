import { describe, expect, it } from "vitest";
import {
  chooseTarget,
  comparisonLabel,
  readStoredTarget,
  SOURCE_TEXT,
  targetKey,
} from "../../src/core/app-target";

describe("chooseTarget", () => {
  it("選んだフォルダーが、チャットの作業フォルダーより先", () => {
    expect(chooseTarget("/a", "/b")).toEqual({ source: "explicit", path: "/a" });
  });
  it("選んでいなければ、チャットの作業フォルダー", () => {
    expect(chooseTarget(null, "/b")).toEqual({ source: "session", path: "/b" });
    expect(chooseTarget(undefined, "/b")).toEqual({ source: "session", path: "/b" });
  });
  it("どちらもなければ、none", () => {
    expect(chooseTarget(null, null)).toEqual({ source: "none", path: null });
  });
  it("絶対パスでないもの、空、NUL は、ないものとする", () => {
    expect(chooseTarget("rel", "/b")).toEqual({ source: "session", path: "/b" });
    expect(chooseTarget("", "")).toEqual({ source: "none", path: null });
    expect(chooseTarget("/a\0", "x")).toEqual({ source: "none", path: null });
  });
});

describe("覚えた選択", () => {
  it("鍵は、セッションごと", () => {
    expect(targetKey("dashboard:chat-1")).toBe("rsv.app-target:dashboard:chat-1");
  });
  it("壊れた値、長すぎる値は、ないものとする", () => {
    expect(readStoredTarget("/a/b")).toBe("/a/b");
    expect(readStoredTarget(null)).toBeNull();
    expect(readStoredTarget("x")).toBeNull();
    expect(readStoredTarget(`/${"a".repeat(4096)}`)).toBeNull();
    expect(readStoredTarget(`/${"a".repeat(4095)}`)).not.toBeNull();
  });
});

describe("comparisonLabel", () => {
  it("作業ツリーのブランチと、基準", () => {
    expect(
      comparisonLabel({
        kind: "linked",
        name: "wt-x",
        ref: "feat/x",
        detached: null,
        base: "main",
      }),
    ).toBe("作業ツリー wt-x の feat/x ↔ 基準 main");
  });
  it("ふつうのフォルダー、切り離し、基準なし", () => {
    expect(
      comparisonLabel({ kind: "plain", name: "repo", ref: null, detached: "abc1234", base: null }),
    ).toBe("フォルダー repo の コミット abc1234(ブランチではない) ↔ 基準ブランチなし");
    expect(
      comparisonLabel({ kind: "plain", name: "repo", ref: null, detached: null, base: "main" }),
    ).toBe("フォルダー repo の ブランチなし ↔ 基準 main");
  });
  it("どこから決めたかの文", () => {
    expect(SOURCE_TEXT).toEqual({
      explicit: "選んだフォルダー",
      session: "このチャットの作業フォルダー",
      none: "未選択",
    });
  });
});
