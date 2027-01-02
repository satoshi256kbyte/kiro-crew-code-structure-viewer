import { describe, expect, it } from "vitest";
import { loadMetrics } from "../../src/core/metrics-service";
import type { CommitTimePort, FileTimePort, GitPort, WorkTreePort } from "../../src/core/ports";

const T = (iso: string): number => Date.parse(`2027-01-02T${iso}Z`);
const NOW = T("12:00:00");

interface Setup {
  changes: { status: "A" | "M" | "D"; path: string }[];
  /** 作業中のフォルダーにあるファイル(文字)。 */
  work?: Record<string, string>;
  /** ブランチの先頭にあるファイル(文字)。 */
  branch?: Record<string, string>;
  /** 作業中のフォルダーのファイルの更新時刻。 */
  mtimes?: Record<string, number>;
  /** パスごとの、最後のコミットの時刻。 */
  commits?: Record<string, number>;
  current?: string | null;
  ports?: "both" | "none";
}

function build(s: Setup): {
  git: GitPort;
  work: WorkTreePort;
  file: FileTimePort;
  commit: CommitTimePort;
  calls: { commit: string[][]; file: string[][] };
} {
  const calls = { commit: [] as string[][], file: [] as string[][] };
  const git: GitPort = {
    listBranches: () => Promise.resolve(["feature/x", "main"]),
    currentBranch: () => Promise.resolve(s.current === undefined ? "feature/x" : s.current),
    originHead: () => Promise.resolve(null),
    diff: () =>
      Promise.resolve({
        nameStatus: s.changes.flatMap((c) => [c.status, c.path]).join("\0") + "\0",
        numstat: s.changes.map((c) => `1\t1\t${c.path}`).join("\0") + "\0",
      }),
    fileDiff: () => Promise.resolve(""),
    readBranchFile: (_b, path) => Promise.resolve(s.branch?.[path] ?? null),
    readBaseFile: () => Promise.resolve(null),
    findClassFiles: () => Promise.resolve([]),
    findBaseClassFiles: () => Promise.resolve([]),
  };
  const work: WorkTreePort = { readWorkFile: (path) => Promise.resolve(s.work?.[path] ?? null) };
  const file: FileTimePort = {
    workFileTimes(paths) {
      calls.file.push([...paths]);
      const out = new Map<string, number>();
      for (const p of paths) {
        const t = s.mtimes?.[p];
        if (t !== undefined) out.set(p, t);
      }
      return Promise.resolve(out);
    },
  };
  const commit: CommitTimePort = {
    lastCommitTime(_ref, paths) {
      calls.commit.push([...paths]);
      const times = paths.flatMap((p) => (s.commits?.[p] === undefined ? [] : [s.commits[p]]));
      return Promise.resolve(times.length === 0 ? null : Math.max(...times));
    },
  };
  return { git, work, file, commit, calls };
}

const lcov = (...paths: string[]): string =>
  paths.map((p) => `SF:${p}\nLF:10\nLH:5\nend_of_record\n`).join("");
const radon = (path: string): string =>
  JSON.stringify({ [path]: [{ type: "function", complexity: 3 }] });

const run = async (s: Setup) => {
  const b = build(s);
  const r = await loadMetrics(
    b.git,
    b.work,
    undefined,
    s.ports === "none" ? { now: NOW } : { fileTimes: b.file, commitTimes: b.commit, now: NOW },
  );
  if (!r.ok) throw new Error(r.error);
  return { value: r.value, calls: b.calls };
};

describe("loadMetrics の freshness(作業中のフォルダー)", () => {
  it("レポートが、変えたファイルより前なら stale(更新時刻。差を秒で返す)", async () => {
    const { value } = await run({
      changes: [{ status: "M", path: "src/a.ts" }],
      work: { "coverage/lcov.info": lcov("src/a.ts") },
      mtimes: { "coverage/lcov.info": T("08:00:00"), "src/a.ts": T("10:00:00") },
    });
    expect(value.freshness).toEqual([
      {
        language: "typescript",
        metric: "coverage",
        state: "stale",
        report: "coverage/lcov.info",
        basis: "modified",
        reportAt: "2027-01-02T08:00:00.000Z",
        sourceAt: "2027-01-02T10:00:00.000Z",
        behindSeconds: 7200,
      },
    ]);
    // 数字は、そのまま返す
    expect(value.files[0]?.metrics.coverage.head).toBe(50);
  });
  it("新しいレポートは、知らせない", async () => {
    const { value } = await run({
      changes: [{ status: "M", path: "src/a.ts" }],
      work: { "coverage/lcov.info": lcov("src/a.ts") },
      mtimes: { "coverage/lcov.info": T("10:00:00"), "src/a.ts": T("08:00:00") },
    });
    expect(value.freshness).toEqual([]);
  });
  it("時計のずれ(許す幅の内)は、知らせない", async () => {
    const { value } = await run({
      changes: [{ status: "M", path: "src/a.ts" }],
      work: { "coverage/lcov.info": lcov("src/a.ts") },
      mtimes: { "coverage/lcov.info": T("09:59:30"), "src/a.ts": T("10:00:00") },
    });
    expect(value.freshness).toEqual([]);
  });
  it("変えたファイルがレポートにないとき、新しければ not-covered", async () => {
    const { value } = await run({
      changes: [{ status: "A", path: "src/new.ts" }],
      work: { "coverage/lcov.info": lcov("src/other.ts") },
      mtimes: { "coverage/lcov.info": T("10:00:00"), "src/new.ts": T("09:00:00") },
    });
    expect(value.freshness.map((f) => [f.state, f.metric])).toEqual([["not-covered", "coverage"]]);
  });
  it("1 つでも入っていれば、not-covered にしない", async () => {
    const { value } = await run({
      changes: [
        { status: "A", path: "src/new.ts" },
        { status: "M", path: "src/a.ts" },
      ],
      work: { "coverage/lcov.info": lcov("src/a.ts") },
      mtimes: {
        "coverage/lcov.info": T("10:00:00"),
        "src/new.ts": T("09:00:00"),
        "src/a.ts": T("09:00:00"),
      },
    });
    expect(value.freshness).toEqual([]);
  });
  it("指摘のあるファイルだけを書く形式(ruff)と、複雑度には、not-covered を出さない", async () => {
    const { value } = await run({
      changes: [{ status: "M", path: "lib/a.py" }],
      work: { "ruff.json": "[]", "radon.json": radon("lib/other.py") },
      mtimes: {
        "ruff.json": T("10:00:00"),
        "radon.json": T("10:00:00"),
        "lib/a.py": T("09:00:00"),
      },
    });
    expect(value.freshness).toEqual([]);
  });
  it("文書と、生成されたファイルだけの変更は、知らせない", async () => {
    const { value } = await run({
      changes: [
        { status: "M", path: "docs/a.md" },
        { status: "M", path: "src/api.d.ts" },
      ],
      work: { "coverage/lcov.info": lcov("src/x.ts") },
      mtimes: { "coverage/lcov.info": T("01:00:00"), "src/api.d.ts": T("11:00:00") },
    });
    expect(value.freshness).toEqual([]);
  });
  it("テストだけの変更は、カバレッジだけ知らせる(複雑度は知らせない)", async () => {
    const { value } = await run({
      changes: [{ status: "M", path: "tests/test_a.py" }],
      work: {
        "coverage.xml": '<coverage><class filename="tests/test_a.py" line-rate="0.5"/></coverage>',
        "radon.json": radon("lib/x.py"),
      },
      mtimes: {
        "coverage.xml": T("08:00:00"),
        "radon.json": T("08:00:00"),
        "tests/test_a.py": T("11:00:00"),
      },
    });
    expect(value.freshness.map((f) => f.metric)).toEqual(["coverage"]);
  });
  it("削除したファイルだけなら、知らせない", async () => {
    const { value } = await run({
      changes: [{ status: "D", path: "src/a.ts" }],
      work: { "coverage/lcov.info": lcov("src/x.ts") },
      mtimes: { "coverage/lcov.info": T("01:00:00"), "src/a.ts": T("11:00:00") },
    });
    expect(value.freshness).toEqual([]);
  });
  it("レポートの時刻が、ずっと先(時計の誤り)なら、知らせない", async () => {
    const { value } = await run({
      changes: [{ status: "M", path: "src/a.ts" }],
      work: { "coverage/lcov.info": lcov("src/a.ts") },
      mtimes: { "coverage/lcov.info": NOW + 3 * 24 * 3_600_000, "src/a.ts": T("11:00:00") },
    });
    expect(value.freshness).toEqual([]);
  });
  it("時刻が取れない(ファイルの時刻がない)ときは、知らせない", async () => {
    const { value } = await run({
      changes: [{ status: "M", path: "src/a.ts" }],
      work: { "coverage/lcov.info": lcov("src/a.ts") },
    });
    expect(value.freshness).toEqual([]);
  });
  it("言語ごとに、別に見る(Python は古く、TypeScript は新しい)", async () => {
    const { value } = await run({
      changes: [
        { status: "M", path: "lib/a.py" },
        { status: "M", path: "src/a.ts" },
      ],
      work: {
        "coverage.xml": '<coverage><class filename="lib/a.py" line-rate="0.5"/></coverage>',
        "coverage/lcov.info": lcov("src/a.ts"),
      },
      mtimes: {
        "coverage.xml": T("06:00:00"),
        "coverage/lcov.info": T("10:00:00"),
        "lib/a.py": T("09:00:00"),
        "src/a.ts": T("09:00:00"),
      },
    });
    expect(value.freshness.map((f) => `${f.language}:${f.metric}`)).toEqual(["python:coverage"]);
  });
  it("レポートが読めない(未取得)ものは、freshness に入れない", async () => {
    const { value } = await run({
      changes: [{ status: "M", path: "src/a.ts" }],
      mtimes: { "src/a.ts": T("11:00:00") },
    });
    expect(value.unavailable.length).toBeGreaterThan(0);
    expect(value.freshness).toEqual([]);
  });
  it("口がつながっていないときは、見ない(空)", async () => {
    const { value } = await run({
      ports: "none",
      changes: [{ status: "M", path: "src/a.ts" }],
      work: { "coverage/lcov.info": lcov("src/a.ts") },
    });
    expect(value.freshness).toEqual([]);
  });
  it("時刻は、まとめて読む(ファイルごとに呼ばない)", async () => {
    const changes = Array.from({ length: 100 }, (_, i) => ({
      status: "M" as const,
      path: `src/f${String(i)}.ts`,
    }));
    const { calls } = await run({
      changes,
      work: { "coverage/lcov.info": lcov("src/f0.ts") },
      mtimes: { "coverage/lcov.info": T("08:00:00") },
    });
    expect(calls.file.length).toBeLessThanOrEqual(8);
    expect(calls.commit).toEqual([]);
  });
});

describe("loadMetrics の freshness(コミットの時刻)", () => {
  const reportIn = { "coverage/lcov.info": lcov("src/a.ts") };
  it("編集中でないブランチは、レポートのコミットと、コードのコミットで比べる", async () => {
    const { value, calls } = await run({
      current: "main",
      changes: [{ status: "M", path: "src/a.ts" }],
      branch: reportIn,
      commits: { "coverage/lcov.info": T("08:00:00"), "src/a.ts": T("10:00:00") },
    });
    expect(value.freshness).toEqual([
      expect.objectContaining({
        state: "stale",
        basis: "committed",
        report: "coverage/lcov.info",
        behindSeconds: 7200,
      }),
    ]);
    expect(calls.file).toEqual([]);
  });
  it("作業中のフォルダーにないレポート(ブランチの中だけ)も、コミットの時刻で比べる", async () => {
    const { value } = await run({
      changes: [{ status: "M", path: "src/a.ts" }],
      branch: reportIn,
      commits: { "coverage/lcov.info": T("08:00:00"), "src/a.ts": T("10:00:00") },
    });
    expect(value.freshness[0]?.basis).toBe("committed");
  });
  it("同じコミットにあるなら、知らせない。5 分の内も知らせない", async () => {
    const same = await run({
      current: "main",
      changes: [{ status: "M", path: "src/a.ts" }],
      branch: reportIn,
      commits: { "coverage/lcov.info": T("10:00:00"), "src/a.ts": T("10:00:00") },
    });
    expect(same.value.freshness).toEqual([]);
    const skew = await run({
      current: "main",
      changes: [{ status: "M", path: "src/a.ts" }],
      branch: reportIn,
      commits: { "coverage/lcov.info": T("09:56:00"), "src/a.ts": T("10:00:00") },
    });
    expect(skew.value.freshness).toEqual([]);
  });
  it("コミットの時刻は、言語とテストの扱いごとに 1 回ずつ、まとめて読む", async () => {
    const changes = Array.from({ length: 100 }, (_, i) => ({
      status: "M" as const,
      path: `src/f${String(i)}.ts`,
    }));
    const { calls } = await run({
      current: "main",
      changes,
      branch: reportIn,
      commits: { "coverage/lcov.info": T("08:00:00"), "src/f1.ts": T("10:00:00") },
    });
    // レポート 1 回 + コード 1 回(カバレッジの TypeScript だけが、レポートを持つ)
    expect(calls.commit.length).toBe(2);
  });
});
