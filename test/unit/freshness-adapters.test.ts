import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGitPort } from "../../src/adapters/git";
import { createWorkTreePort } from "../../src/adapters/work-tree";
import { loadMetrics } from "../../src/core/metrics-service";

let dir: string;
let outside: string;

const git = (env: Record<string, string>, ...args: string[]): string =>
  execFileSync(
    "git",
    ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args],
    { cwd: dir, encoding: "utf8", env: { ...process.env, ...env } },
  );
const put = (path: string, text: string): void => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};
const commitAt = (iso: string, message: string): void => {
  git({ GIT_AUTHOR_DATE: iso, GIT_COMMITTER_DATE: iso }, "add", "-A");
  git({ GIT_AUTHOR_DATE: iso, GIT_COMMITTER_DATE: iso }, "commit", "-q", "-m", message);
};

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "rsv-fresh-"));
  outside = mkdtempSync(join(tmpdir(), "rsv-fresh-out-"));
  git({}, "init", "-q", "-b", "main");
  put("a.py", "a = 1\n");
  commitAt("2027-01-01T08:00:00Z", "a");
  put("b.py", "b = 1\n");
  commitAt("2027-01-01T09:00:00Z", "b");
  put("a.py", "a = 2\n");
  commitAt("2027-01-01T10:00:00Z", "a2");
  writeFileSync(join(outside, "secret.txt"), "x");
  symlinkSync(join(outside, "secret.txt"), join(dir, "link.txt"));
  put("old.txt", "old");
  utimesSync(
    join(dir, "old.txt"),
    new Date("2020-01-01T00:00:00Z"),
    new Date("2020-01-01T00:00:00Z"),
  );
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
});

describe("createGitPort().lastCommitTime", () => {
  it("パスのどれかを最後に変えたコミットの時刻(ミリ秒)を、1 回で返す", async () => {
    const port = createGitPort(dir);
    expect(await port.lastCommitTime("main", ["a.py"])).toBe(Date.parse("2027-01-01T10:00:00Z"));
    expect(await port.lastCommitTime("main", ["b.py"])).toBe(Date.parse("2027-01-01T09:00:00Z"));
    expect(await port.lastCommitTime("main", ["b.py", "a.py"])).toBe(
      Date.parse("2027-01-01T10:00:00Z"),
    );
  });
  it("変えたコミットがなければ null。パスがなくても null", async () => {
    const port = createGitPort(dir);
    expect(await port.lastCommitTime("main", ["nope.py"])).toBeNull();
    expect(await port.lastCommitTime("main", [])).toBeNull();
  });
  it("パスが多くても、分けて読み、最大を返す(パターンとして読まない)", async () => {
    const port = createGitPort(dir);
    const many = [...Array.from({ length: 450 }, (_, i) => `gen/f${String(i)}.py`), "b.py"];
    expect(await port.lastCommitTime("main", many)).toBe(Date.parse("2027-01-01T09:00:00Z"));
    expect(await port.lastCommitTime("main", ["*.py"])).toBeNull();
  });
});

describe("createWorkTreePort().workFileTimes", () => {
  it("普通のファイルの更新時刻(ミリ秒)を返す", async () => {
    const times = await createWorkTreePort(dir).workFileTimes(["old.txt", "a.py"]);
    expect(times.get("old.txt")).toBe(Date.parse("2020-01-01T00:00:00Z"));
    expect(times.get("a.py")).toBeGreaterThan(Date.parse("2026-01-01T00:00:00Z"));
  });
  it("ない、フォルダー、外へ出るリンク、`..`、絶対パスは、入れない", async () => {
    const times = await createWorkTreePort(dir).workFileTimes([
      "missing.py",
      ".git",
      "link.txt",
      "../x",
      join(outside, "secret.txt"),
      "",
    ]);
    expect([...times.keys()]).toEqual([]);
  });
  it("100 ファイルの時刻を、3 秒以内に読む(コミットの時刻も)", async () => {
    const paths = Array.from({ length: 100 }, (_, i) => `many/f${String(i)}.py`);
    for (const p of paths) put(p, "x = 1\n");
    commitAt("2027-01-01T11:00:00Z", "many");
    const started = Date.now();
    const times = await createWorkTreePort(dir).workFileTimes(paths);
    const last = await createGitPort(dir).lastCommitTime("main", paths);
    expect(Date.now() - started).toBeLessThan(3000);
    expect(times.size).toBe(100);
    expect(last).toBe(Date.parse("2027-01-01T11:00:00Z"));
  });
});

describe("実際の git と、実際のファイルで、loadMetrics が古いかもしれないレポートを見つける", () => {
  const now = Date.parse("2027-01-02T00:00:00Z");
  const report = '<coverage><class filename="lib/n.py" line-rate="0.5"/></coverage>';
  beforeAll(() => {
    git({}, "checkout", "-q", "-b", "feature/f", "main");
    put("coverage.xml", report);
    commitAt("2027-01-01T08:00:00Z", "report");
    put("lib/n.py", "n = 1\n");
    commitAt("2027-01-01T10:00:00Z", "source");
    git({}, "checkout", "-q", "main");
  });

  it("編集中でないブランチは、コミットの時刻で比べる", async () => {
    const g = createGitPort(dir);
    const w = createWorkTreePort(dir);
    const r = await loadMetrics(g, w, "feature/f", { fileTimes: w, commitTimes: g, now });
    if (!r.ok) throw new Error(r.error);
    expect(r.value.freshness).toEqual([
      expect.objectContaining({
        language: "python",
        metric: "coverage",
        state: "stale",
        basis: "committed",
        report: "coverage.xml",
        behindSeconds: 7200,
      }),
    ]);
  });

  it("編集中のブランチは、作業中のフォルダーの更新時刻で比べる。新しくすれば、知らせない", async () => {
    git({}, "checkout", "-q", "feature/f");
    const g = createGitPort(dir);
    const w = createWorkTreePort(dir);
    const at = (iso: string): Date => new Date(iso);
    utimesSync(join(dir, "coverage.xml"), at("2027-01-01T08:00:00Z"), at("2027-01-01T08:00:00Z"));
    utimesSync(join(dir, "lib/n.py"), at("2027-01-01T10:00:00Z"), at("2027-01-01T10:00:00Z"));
    const stale = await loadMetrics(g, w, "feature/f", { fileTimes: w, commitTimes: g, now });
    if (!stale.ok) throw new Error(stale.error);
    expect(stale.value.freshness).toEqual([
      expect.objectContaining({ state: "stale", basis: "modified", behindSeconds: 7200 }),
    ]);
    utimesSync(join(dir, "coverage.xml"), at("2027-01-01T11:00:00Z"), at("2027-01-01T11:00:00Z"));
    const fresh = await loadMetrics(g, w, "feature/f", { fileTimes: w, commitTimes: g, now });
    if (!fresh.ok) throw new Error(fresh.error);
    expect(fresh.value.freshness).toEqual([]);
    git({}, "checkout", "-q", "main");
  });
});
