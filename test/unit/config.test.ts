import { describe, expect, it } from "vitest";
import {
  DEFAULT_HOST,
  DEFAULT_PORT,
  DEFAULT_WEB_ROOT,
  parsePort,
  readListenConfig,
  readTargetConfig,
} from "../../src/core/config";

describe("parsePort", () => {
  it("正しい番号はそのまま使う", () => {
    expect(parsePort("1")).toBe(1);
    expect(parsePort("65535")).toBe(65535);
  });
  it("正しくない値は既定に戻す", () => {
    for (const v of [undefined, "", "0", "65536", "abc", "-1", "80a", "123456"]) {
      expect(parsePort(v)).toBe(DEFAULT_PORT);
    }
  });
});

describe("readListenConfig", () => {
  it("何もなければ 127.0.0.1 の既定のポートにする", () => {
    expect(readListenConfig({})).toEqual({ port: DEFAULT_PORT, host: DEFAULT_HOST });
    expect(readListenConfig({ BIND_HOST: "" }).host).toBe(DEFAULT_HOST);
  });
  it("環境変数を使う", () => {
    expect(readListenConfig({ PORT: "9000", BIND_HOST: "0.0.0.0" })).toEqual({
      port: 9000,
      host: "0.0.0.0",
    });
  });
});

describe("readTargetConfig", () => {
  it("何もなければ、対象なしで、画面は dist/web", () => {
    expect(readTargetConfig({})).toEqual({ targetRepo: null, webRoot: DEFAULT_WEB_ROOT });
    expect(readTargetConfig({ TARGET_REPO: "", WEB_ROOT: "" })).toEqual({
      targetRepo: null,
      webRoot: DEFAULT_WEB_ROOT,
    });
  });
  it("絶対パスだけを、対象として使う", () => {
    expect(readTargetConfig({ TARGET_REPO: "/repo", WEB_ROOT: "/w" })).toEqual({
      targetRepo: "/repo",
      webRoot: "/w",
    });
    expect(readTargetConfig({ TARGET_REPO: "repo" }).targetRepo).toBeNull();
    expect(readTargetConfig({ TARGET_REPO: "../repo" }).targetRepo).toBeNull();
  });
});
