import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { dataDirOf, loadSettings, parseSettings } from "../../src/app/settings";

const dir = mkdtempSync(join(tmpdir(), "rsv-app-settings-"));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("parseSettings", () => {
  it("allowedRoots の絶対パスだけを取る", () => {
    expect(
      parseSettings(JSON.stringify({ allowedRoots: ["/a", "rel", 1, "/b\0", "/c"] }), "/home/u"),
    ).toEqual({ allowedRoots: ["/a", "/c"] });
  });
  it("ない、壊れている、空、形が違うときは、ホームだけ", () => {
    for (const text of [null, "{", "null", "[]", '{"allowedRoots":[]}', '{"allowedRoots":"x"}']) {
      expect(parseSettings(text, "/home/u")).toEqual({ allowedRoots: ["/home/u"] });
    }
    expect(parseSettings(null, "")).toEqual({ allowedRoots: [] });
  });
  it("50 件まで。4096 文字を超える項目は捨てる", () => {
    const many = Array.from({ length: 60 }, (_, i) => `/r${String(i)}`);
    expect(parseSettings(JSON.stringify({ allowedRoots: many }), "/h").allowedRoots).toHaveLength(
      50,
    );
    expect(parseSettings(JSON.stringify({ allowedRoots: [`/${"a".repeat(4096)}`] }), "/h")).toEqual(
      { allowedRoots: ["/h"] },
    );
  });
});

describe("dataDirOf と loadSettings", () => {
  it("App のデータのフォルダーの settings.json を読む", async () => {
    mkdirSync(join(dir, "apps", "sabun-miru", "data"), { recursive: true });
    writeFileSync(
      join(dir, "apps", "sabun-miru", "data", "settings.json"),
      JSON.stringify({ allowedRoots: ["/work"] }),
    );
    const env = { KIROCREW_HOME: dir, KIROCREW_APP_NAME: "sabun-miru", HOME: "/home/u" };
    expect(dataDirOf(env)).toBe(join(dir, "apps", "sabun-miru", "data"));
    expect(await loadSettings(env)).toEqual({ allowedRoots: ["/work"] });
  });
  it("わからない、形が違う名前、ないファイルのときは、ホームだけ", async () => {
    expect(dataDirOf({})).toBeNull();
    expect(dataDirOf({ KIROCREW_HOME: "rel", KIROCREW_APP_NAME: "x" })).toBeNull();
    expect(dataDirOf({ KIROCREW_HOME: dir, KIROCREW_APP_NAME: "../x" })).toBeNull();
    expect(dataDirOf({ KIROCREW_HOME: dir })).toBeNull();
    expect(await loadSettings({ HOME: "/home/u" })).toEqual({ allowedRoots: ["/home/u"] });
    expect(
      await loadSettings({ KIROCREW_HOME: dir, KIROCREW_APP_NAME: "none", HOME: "/h" }),
    ).toEqual({ allowedRoots: ["/h"] });
  });
});
