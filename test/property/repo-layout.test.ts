import { test } from "@fast-check/vitest";
import * as fc from "fast-check";
import { join } from "node:path";
import { expect } from "vitest";
import { isInside, parseGitFile, parseHead } from "../../src/core/repo-layout";

const segment = fc.stringMatching(/^[a-z0-9._-]{1,8}$/).filter((s) => s !== "." && s !== "..");
const absolute = fc.array(segment, { minLength: 0, maxLength: 5 }).map((p) => join("/", ...p));

test.prop([absolute, fc.array(segment, { maxLength: 4 })])(
  "root の下に足したパスは、中",
  (root, rest) => {
    expect(isInside(root, join(root, ...rest))).toBe(true);
  },
);

test.prop([absolute, segment])("兄弟のフォルダーは、外", (root, name) => {
  fc.pre(root !== "/");
  expect(isInside(root, `${root}${name}`)).toBe(false);
});

test.prop([fc.string()])("parseHead と parseGitFile は、どんな文字でも投げない", (text) => {
  expect(() => parseHead(text)).not.toThrow();
  expect(() => parseGitFile(text)).not.toThrow();
});

test.prop([segment, segment])("ブランチ名は、そのまま戻る", (a, b) => {
  expect(parseHead(`ref: refs/heads/${a}/${b}\n`)).toEqual({ ref: `${a}/${b}`, sha: null });
});
