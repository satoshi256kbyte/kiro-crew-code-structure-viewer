import { describe, expect, it } from "vitest";
import {
  cdkOutDir,
  cdkOutDirOfTemplate,
  isCdkJsonPath,
  isTemplateCandidatePath,
  looksLikeTemplate,
} from "../../src/core/iac-paths";

describe("テンプレートの候補", () => {
  it("拡張子が json、yaml、yml、template のものだけ。大文字でもよい", () => {
    for (const p of ["a.json", "a/b.yaml", "a.yml", "x.template", "A.YAML", "a.b.Json"]) {
      expect(isTemplateCandidatePath(p)).toBe(true);
    }
    for (const p of ["a.tf", "a.txt", "a.jsonl", "yaml", "a.json.bak", "a.yaml/b"]) {
      expect(isTemplateCandidatePath(p)).toBe(false);
    }
  });
  it("node_modules と cdk.out の中、決まった名前は、対象にしない", () => {
    for (const p of [
      "node_modules/a/b.json",
      "x/node_modules/b.yaml",
      "cdk.out/S.template.json",
      "a/cdk.out/x/y.json",
      "package.json",
      "a/package-lock.json",
      "pnpm-lock.yaml",
      "tsconfig.json",
      "cdk.json",
      "cdk.context.json",
      "npm-shrinkwrap.json",
    ]) {
      expect(isTemplateCandidatePath(p)).toBe(false);
    }
    expect(isTemplateCandidatePath("cdk.outer/x.json")).toBe(true);
    expect(isTemplateCandidatePath("a/my-package.json")).toBe(true);
  });
});

describe("テンプレートの印", () => {
  it("AWSTemplateFormatVersion、または Resources と AWS:: の両方がある", () => {
    expect(looksLikeTemplate("AWSTemplateFormatVersion: x")).toBe(true);
    expect(looksLikeTemplate("Resources:\n  A:\n    Type: AWS::S3::Bucket")).toBe(true);
    expect(looksLikeTemplate("Resources: {}")).toBe(false);
    expect(looksLikeTemplate("Type: AWS::S3::Bucket")).toBe(false);
    expect(looksLikeTemplate("")).toBe(false);
  });
});

describe("CDK の出力先", () => {
  it("cdk.out の直下の *.template.json の、cdk.out のパス", () => {
    expect(cdkOutDirOfTemplate("cdk.out/S.template.json")).toBe("cdk.out");
    expect(cdkOutDirOfTemplate("a/b/cdk.out/S.template.json")).toBe("a/b/cdk.out");
    for (const p of [
      "cdk.out/a/S.template.json",
      "cdk.out/S.json",
      "xcdk.out/S.template.json",
      "cdk.out/.template.json",
      "S.template.json",
    ]) {
      expect(cdkOutDirOfTemplate(p)).toBeNull();
    }
  });
  it("cdk.json だけ。node_modules と cdk.out の中は除く", () => {
    expect(isCdkJsonPath("cdk.json")).toBe(true);
    expect(isCdkJsonPath("a/cdk.json")).toBe(true);
    for (const p of [
      "a/cdk.json.bak",
      "a/xcdk.json",
      "node_modules/p/cdk.json",
      "cdk.out/cdk.json",
      "cdk.jsonx",
    ]) {
      expect(isCdkJsonPath(p)).toBe(false);
    }
  });
  it("output は、文字で、リポジトリの中の相対パスのときだけ使う", () => {
    expect(cdkOutDir("", undefined)).toBe("cdk.out");
    expect(cdkOutDir("app", undefined)).toBe("app/cdk.out");
    expect(cdkOutDir("app", "build/out")).toBe("app/build/out");
    expect(cdkOutDir("", "build")).toBe("build");
    expect(cdkOutDir("app", "./build/")).toBe("app/build");
    for (const bad of [
      "../x",
      "a/../b",
      "/abs",
      "a\\b",
      "",
      "./",
      "a//b",
      "a/./b",
      "x\0y",
      1,
      null,
      {},
      ["a"],
    ]) {
      expect(cdkOutDir("app", bad)).toBe("app/cdk.out");
    }
  });
});
