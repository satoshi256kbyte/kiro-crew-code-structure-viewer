import { describe, expect, it } from "vitest";
import {
  cdkSourcePaths,
  changedCode,
  FUTURE_LIMIT_MS,
  isGeneratedPath,
  isTestPath,
  judgeFreshness,
  TOLERANCE_MS,
  toEntry,
} from "../../src/core/freshness";

const NOW = Date.parse("2027-01-02T12:00:00Z");
const HOUR = 3_600_000;

describe("isGeneratedPath", () => {
  it.each([
    "src/api.d.ts",
    "web/app.min.ts",
    "lib/x_pb2.py",
    "lib/x_pb2_grpc.py",
    "src/x.generated.ts",
    "src/x.pb.ts",
    "node_modules/a/b.ts",
    "pkg/dist/a.ts",
    "build/a.py",
    "src/__generated__/a.ts",
    ".venv/lib/a.py",
    "a/__pycache__/b.py",
  ])("%s は生成されたファイル", (path) => {
    expect(isGeneratedPath(path)).toBe(true);
  });
  it.each(["src/app.ts", "lib/calc.py", "distance/a.ts", "src/builder.py"])(
    "%s は生成されたファイルでない(名前の一部が似ているだけ)",
    (path) => {
      expect(isGeneratedPath(path)).toBe(false);
    },
  );
});

describe("isTestPath", () => {
  it.each([
    "tests/a.py",
    "test/a.ts",
    "src/__tests__/a.ts",
    "lib/test_calc.py",
    "lib/calc_test.py",
    "lib/conftest.py",
    "src/a.test.ts",
    "src/a.spec.tsx",
  ])("%s はテスト", (path) => {
    expect(isTestPath(path)).toBe(true);
  });
  it.each(["src/app.ts", "lib/contest.py", "src/latest.ts", "lib/testing_tools.py"])(
    "%s はテストでない",
    (path) => {
      expect(isTestPath(path)).toBe(false);
    },
  );
});

describe("changedCode", () => {
  const files = [
    { path: "lib/a.py", status: "modified" as const, language: "python" as const },
    { path: "tests/test_a.py", status: "added" as const, language: "python" as const },
    { path: "lib/gone.py", status: "deleted" as const, language: "python" as const },
    { path: "lib/x_pb2.py", status: "added" as const, language: "python" as const },
    { path: "src/a.ts", status: "modified" as const, language: "typescript" as const },
  ];
  it("削除、生成されたファイル、ほかの言語を外す。カバレッジはテストを数える", () => {
    expect(changedCode(files, "python", "coverage")).toEqual(["lib/a.py", "tests/test_a.py"]);
  });
  it("複雑度、重複コード、リントはテストを数えない", () => {
    for (const metric of ["complexity", "duplication", "lint"] as const) {
      expect(changedCode(files, "python", metric)).toEqual(["lib/a.py"]);
    }
  });
  it("言語で分ける", () => {
    expect(changedCode(files, "typescript", "coverage")).toEqual(["src/a.ts"]);
  });
});

describe("judgeFreshness", () => {
  const base = { basis: "modified" as const, now: NOW, covered: null };
  it("レポートが変更より、許す幅を超えて前なら stale", () => {
    expect(judgeFreshness({ ...base, reportAt: NOW - 2 * HOUR, sourceAt: NOW - HOUR })).toBe(
      "stale",
    );
  });
  it("新しいレポートは知らせない", () => {
    expect(judgeFreshness({ ...base, reportAt: NOW - HOUR, sourceAt: NOW - 2 * HOUR })).toBeNull();
  });
  it("許す幅の内(時計のずれ)は知らせない。境の値も知らせない", () => {
    const tol = TOLERANCE_MS.modified;
    expect(judgeFreshness({ ...base, reportAt: NOW - tol, sourceAt: NOW })).toBeNull();
    expect(judgeFreshness({ ...base, reportAt: NOW - tol - 1, sourceAt: NOW })).toBe("stale");
    const c = TOLERANCE_MS.committed;
    const committed = { ...base, basis: "committed" as const };
    expect(judgeFreshness({ ...committed, reportAt: NOW - c, sourceAt: NOW })).toBeNull();
    expect(judgeFreshness({ ...committed, reportAt: NOW - c - 1, sourceAt: NOW })).toBe("stale");
    expect(judgeFreshness({ ...committed, reportAt: NOW - 2 * 60_000, sourceAt: NOW })).toBeNull();
  });
  it("時刻が取れないときは知らせない", () => {
    expect(judgeFreshness({ ...base, reportAt: null, sourceAt: NOW })).toBeNull();
    expect(judgeFreshness({ ...base, reportAt: NOW - HOUR, sourceAt: null })).toBeNull();
    expect(judgeFreshness({ ...base, reportAt: null, sourceAt: null, covered: false })).toBeNull();
  });
  it("レポートの時刻が、ずっと先の未来なら知らせない(時計の誤り)", () => {
    const reportAt = NOW + FUTURE_LIMIT_MS + 1;
    expect(judgeFreshness({ ...base, reportAt, sourceAt: reportAt + 10 * HOUR })).toBeNull();
    expect(judgeFreshness({ ...base, reportAt, sourceAt: null, covered: false })).toBeNull();
  });
  it("新しいが、変えたファイルが入っていなければ not-covered。古ければ stale が先", () => {
    expect(judgeFreshness({ ...base, reportAt: NOW, sourceAt: NOW - HOUR, covered: false })).toBe(
      "not-covered",
    );
    expect(
      judgeFreshness({ ...base, reportAt: NOW - 2 * HOUR, sourceAt: NOW, covered: false }),
    ).toBe("stale");
    expect(judgeFreshness({ ...base, reportAt: NOW, sourceAt: NOW, covered: true })).toBeNull();
  });
  it("変更の時刻が取れなくても、新しいレポートに変えたファイルがなければ not-covered", () => {
    expect(judgeFreshness({ ...base, reportAt: NOW, sourceAt: null, covered: false })).toBe(
      "not-covered",
    );
  });
});

describe("toEntry", () => {
  it("時刻は ISO 8601(UTC)、差は秒(整数。負にならない)", () => {
    const entry = toEntry({
      language: "python",
      metric: "coverage",
      state: "stale",
      report: "coverage.xml",
      basis: "committed",
      reportAt: Date.parse("2027-01-02T08:00:00Z"),
      sourceAt: Date.parse("2027-01-02T10:00:00Z"),
    });
    expect(entry).toEqual({
      language: "python",
      metric: "coverage",
      state: "stale",
      report: "coverage.xml",
      basis: "committed",
      reportAt: "2027-01-02T08:00:00.000Z",
      sourceAt: "2027-01-02T10:00:00.000Z",
      behindSeconds: 7200,
    });
    const none = toEntry({
      language: "python",
      metric: "lint",
      state: "not-covered",
      report: "ruff.json",
      basis: "modified",
      reportAt: 1000,
      sourceAt: null,
    });
    expect(none.sourceAt).toBeNull();
    expect(none.behindSeconds).toBeNull();
    const ahead = toEntry({
      language: "python",
      metric: "lint",
      state: "not-covered",
      report: "ruff.json",
      basis: "modified",
      reportAt: 5000,
      sourceAt: 1000,
    });
    expect(ahead.behindSeconds).toBe(0);
  });
});

describe("cdkSourcePaths", () => {
  const changes = [
    { path: "infra/lib/stack.ts", status: "modified" as const },
    { path: "infra/bin/app.py", status: "added" as const },
    { path: "infra/cdk.json", status: "modified" as const },
    { path: "infra/README.md", status: "modified" as const },
    { path: "infra/test/stack.test.ts", status: "modified" as const },
    { path: "infra/cdk.out/x.template.json", status: "modified" as const },
    { path: "infra/node_modules/a/b.js", status: "modified" as const },
    { path: "infra/lib/old.ts", status: "deleted" as const },
    { path: "other/lib/x.ts", status: "modified" as const },
    { path: "infra/lib/api.d.ts", status: "modified" as const },
  ];
  it("アプリのフォルダーの、コードと cdk.json だけ", () => {
    expect(cdkSourcePaths(changes, "infra", "infra/cdk.out")).toEqual([
      "infra/bin/app.py",
      "infra/cdk.json",
      "infra/lib/stack.ts",
    ]);
  });
  it("直下のアプリは、リポジトリ全体(出力先の中は外す)", () => {
    expect(cdkSourcePaths(changes, "", "cdk.out")).toContain("other/lib/x.ts");
    expect(cdkSourcePaths(changes, "", "infra/cdk.out")).not.toContain(
      "infra/cdk.out/x.template.json",
    );
  });
});
