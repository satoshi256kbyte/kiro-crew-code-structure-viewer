import { describe, expect, it } from "vitest";
import { countTodos, MAX_TODO_SOURCE, readTodoCount } from "../../src/core/todos";

describe("countTodos", () => {
  it("TODO、FIXME、HACK、XXX の、出てきた数の合計", () => {
    expect(countTodos("# TODO: a\n# FIXME: b\n# HACK c\n# XXX d\n")).toBe(4);
    expect(countTodos("TODO TODO TODO")).toBe(3);
  });
  it("大文字と小文字を区別しない", () => {
    expect(countTodos("todo Todo tOdO fixme FixMe hack Hack xxx Xxx")).toBe(9);
  });
  it("単語の境は見ない(別の語の一部にも当たる)", () => {
    expect(countTodos("hacker shack todos")).toBe(3);
  });
  it("重ならない。XXXX は 1 つ、XXXXXX は 2 つ", () => {
    expect(countTodos("XXXX")).toBe(1);
    expect(countTodos("XXXXXX")).toBe(2);
  });
  it("当たらなければ 0", () => {
    expect(countTodos("")).toBe(0);
    expect(countTodos("x = 1\n# done\n")).toBe(0);
  });
  it("長い入力でも、速く数える", () => {
    const started = Date.now();
    expect(countTodos("a".repeat(900_000) + "TODO")).toBe(1);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe("readTodoCount", () => {
  it("文字がない(null)ときは null", () => {
    expect(readTodoCount(null)).toBeNull();
  });
  it("NUL を含む(文字でない)ときは null", () => {
    expect(readTodoCount("TODO\0")).toBeNull();
  });
  it("1 MB を超えるときは null。ちょうど 1 MB は数える", () => {
    expect(readTodoCount("a".repeat(MAX_TODO_SOURCE + 1))).toBeNull();
    expect(readTodoCount("a".repeat(MAX_TODO_SOURCE))).toBe(0);
  });
  it("数えられるときは、数", () => {
    expect(readTodoCount("// TODO\n")).toBe(1);
  });
});
