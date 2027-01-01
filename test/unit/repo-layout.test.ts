import { describe, expect, it } from "vitest";
import { isInside, parseGitFile, parseHead, shortSha } from "../../src/core/repo-layout";

describe("parseGitFile", () => {
  it("gitdir の 1 行から、パスを取る", () => {
    expect(parseGitFile("gitdir: /a/b/.git/worktrees/x\n")).toBe("/a/b/.git/worktrees/x");
    expect(parseGitFile("gitdir: /a/b\r\n")).toBe("/a/b");
    expect(parseGitFile("gitdir: /a/b")).toBe("/a/b");
  });
  it("読めないものは null", () => {
    expect(parseGitFile("")).toBeNull();
    expect(parseGitFile("gitdir: \n")).toBeNull();
    expect(parseGitFile("gitdir:/a\n")).toBeNull();
    expect(parseGitFile("xgitdir: /a\n")).toBeNull();
    expect(parseGitFile("gitdir: /a\nmore\n")).toBeNull();
    expect(parseGitFile("gitdir: /a\0b\n")).toBeNull();
  });
});

describe("parseHead", () => {
  const sha = "0123456789abcdef0123456789abcdef01234567";
  it("ブランチを指す", () => {
    expect(parseHead("ref: refs/heads/feat/x\n")).toEqual({ ref: "feat/x", sha: null });
  });
  it("コミットを指す(切り離し)", () => {
    expect(parseHead(`${sha}\n`)).toEqual({ ref: null, sha });
    expect(parseHead(`${sha}${sha.slice(0, 24)}`)).toEqual({
      ref: null,
      sha: `${sha}${sha.slice(0, 24)}`,
    });
  });
  it("ブランチ以外の参照は、どちらも null", () => {
    expect(parseHead("ref: refs/remotes/origin/main\n")).toEqual({ ref: null, sha: null });
    expect(parseHead("ref: refs/heads/\n")).toEqual({ ref: null, sha: null });
  });
  it("読めないものは null", () => {
    expect(parseHead("")).toBeNull();
    expect(parseHead("zzz")).toBeNull();
    expect(parseHead(sha.slice(0, 39))).toBeNull();
    expect(parseHead(`${sha}0`)).toBeNull();
    expect(parseHead(sha.toUpperCase())).toBeNull();
  });
});

describe("shortSha", () => {
  it("7 文字", () => {
    expect(shortSha("0123456789abcdef")).toBe("0123456");
  });
});

describe("isInside", () => {
  it("同じと、中は true", () => {
    expect(isInside("/a/b", "/a/b")).toBe(true);
    expect(isInside("/a/b", "/a/b/c/d")).toBe(true);
    expect(isInside("/", "/a")).toBe(true);
  });
  it("外と、名前の頭だけが同じものは false", () => {
    expect(isInside("/a/b", "/a")).toBe(false);
    expect(isInside("/a/b", "/a/bc")).toBe(false);
    expect(isInside("/a/b", "/a/b/../c")).toBe(false);
    expect(isInside("/a/b", "/x")).toBe(false);
  });
  it("絶対パスでないものは false", () => {
    expect(isInside("a", "/a")).toBe(false);
    expect(isInside("/a", "a/b")).toBe(false);
  });
  it("`..` で始まる名前のフォルダーは、中", () => {
    expect(isInside("/a", "/a/..b")).toBe(true);
  });
});
