import { describe, expect, it } from "vitest";
import { languageOfPath, MAX_REPORT_CHARS, SOURCES } from "../../src/core/metric-catalog";
import { loadMetrics, MAX_FILES } from "../../src/core/metrics-service";
import type { GitPort, WorkTreePort } from "../../src/core/ports";

interface Setup {
  changes: { status: "A" | "M" | "D"; path: string; binary?: boolean }[];
  /** ブランチの先頭にあるレポート。 */
  branch?: Record<string, string>;
  /** 基準から分かれたところにあるレポート。 */
  base?: Record<string, string>;
  /** 作業中のフォルダーにあるレポート。 */
  work?: Record<string, string>;
  current?: string | null;
}

function setup(s: Setup): { git: GitPort; work: WorkTreePort; reads: string[] } {
  const reads: string[] = [];
  const git: GitPort = {
    listBranches: () => Promise.resolve(["feature/x", "main"]),
    currentBranch: () => Promise.resolve(s.current === undefined ? "feature/x" : s.current),
    originHead: () => Promise.resolve(null),
    diff: () =>
      Promise.resolve({
        nameStatus: s.changes.flatMap((c) => [c.status, c.path]).join("\0") + "\0",
        numstat:
          s.changes
            .map((c) => (c.binary === true ? `-\t-\t${c.path}` : `1\t1\t${c.path}`))
            .join("\0") + "\0",
      }),
    fileDiff: () => Promise.resolve(""),
    readBranchFile(branch, path) {
      reads.push(`branch:${branch}:${path}`);
      return Promise.resolve(s.branch?.[path] ?? null);
    },
    readBaseFile(base, branch, path) {
      reads.push(`base:${base}:${branch}:${path}`);
      return Promise.resolve(s.base?.[path] ?? null);
    },
    findClassFiles: () => Promise.resolve([]),
    findBaseClassFiles: () => Promise.resolve([]),
  };
  const work: WorkTreePort = {
    readWorkFile(path) {
      reads.push(`work:${path}`);
      return Promise.resolve(s.work?.[path] ?? null);
    },
  };
  return { git, work, reads };
}

const lcov = (path: string, found: number, hit: number): string =>
  `SF:${path}\nLF:${String(found)}\nLH:${String(hit)}\nend_of_record\n`;
const radon = (path: string, complexity: number): string =>
  JSON.stringify({ [path]: [{ type: "function", complexity }] });
const cobertura = (path: string, rate: string): string =>
  `<coverage><class filename="${path}" line-rate="${rate}"/></coverage>`;

const load = async (s: Setup, ref?: string) => {
  const { git, work, reads } = setup(s);
  const r = await loadMetrics(git, work, ref);
  if (!r.ok) throw new Error(r.error);
  return { value: r.value, reads };
};

describe("loadMetrics", () => {
  it("編集中のブランチは、作業中のフォルダーのレポートを先に読み、基準は基準から分かれたところから読む", async () => {
    const { value } = await load({
      changes: [{ status: "M", path: "src/a.ts" }],
      work: { "coverage/lcov.info": lcov("src/a.ts", 10, 9) },
      branch: { "coverage/lcov.info": lcov("src/a.ts", 10, 1) },
      base: { "coverage/lcov.info": lcov("src/a.ts", 10, 5) },
    });
    expect(value.branch).toBe("feature/x");
    expect(value.base).toBe("main");
    expect(value.files).toEqual([
      {
        path: "src/a.ts",
        language: "typescript",
        status: "modified",
        metrics: {
          coverage: { head: 90, base: 50 },
          complexity: { head: null, base: null },
          duplication: { head: null, base: null },
          lint: { head: null, base: null },
          todo: { head: null, base: null },
        },
      },
    ]);
  });
  it("作業中のフォルダーにないレポートは、ブランチに入っているものを読む", async () => {
    const { value } = await load({
      changes: [{ status: "M", path: "a.py" }],
      branch: { "coverage.xml": cobertura("a.py", "0.5") },
    });
    expect(value.files[0]?.metrics.coverage).toEqual({ head: 50, base: null });
  });
  it("作業中のフォルダーのレポートが読めない形なら、ブランチのものを使う", async () => {
    const { value } = await load({
      changes: [{ status: "M", path: "a.py" }],
      work: { "coverage.xml": "broken" },
      branch: { "coverage.xml": cobertura("a.py", "0.4") },
    });
    expect(value.files[0]?.metrics.coverage.head).toBe(40);
  });
  it("編集中でないブランチを選ぶと、作業中のフォルダーを読まない", async () => {
    const { value, reads } = await load(
      {
        changes: [{ status: "M", path: "a.py" }],
        current: "main",
        work: { "coverage.xml": cobertura("a.py", "0.9") },
        branch: { "coverage.xml": cobertura("a.py", "0.3") },
      },
      "feature/x",
    );
    expect(value.files[0]?.metrics.coverage.head).toBe(30);
    expect(reads.filter((r) => r.startsWith("work:"))).toEqual([]);
  });
  it("ブランチを指定しないときは、編集中のブランチ。HEAD がブランチを指さないときは、作業中のフォルダーを読まない", async () => {
    const detached = await load({
      changes: [{ status: "M", path: "a.py" }],
      current: null,
      work: { "coverage.xml": cobertura("a.py", "0.9") },
    });
    expect(detached.value.branch).toBe("main");
    expect(detached.reads.filter((r) => r.startsWith("work:"))).toEqual([]);
  });
  it("探すパスを順に読み、最初に読めたものを使う", async () => {
    const { value, reads } = await load({
      changes: [{ status: "M", path: "a.py" }],
      branch: {
        "radon.json": "not json",
        "reports/radon.json": radon("a.py", 7),
        "lizard.csv": `1,99,1,1,1,l,a.py,f,f,1,1`,
      },
    });
    expect(value.files[0]?.metrics.complexity.head).toBe(7);
    expect(reads).not.toContain("branch:feature/x:lizard.csv");
  });
  it("同じパスは、1 回だけ読む(lizard のレポートは、2 つの言語で使う)", async () => {
    const csv = "1,4,1,1,1,l,a.py,f,f,1,1\n1,6,1,1,1,l,b.ts,f,f,1,1\n";
    const { value, reads } = await load({
      changes: [
        { status: "M", path: "a.py" },
        { status: "M", path: "b.ts" },
      ],
      branch: { "lizard.csv": csv },
    });
    expect(value.files.map((f) => f.metrics.complexity.head)).toEqual([4, 6]);
    expect(reads.filter((r) => r === "branch:feature/x:lizard.csv")).toHaveLength(1);
  });
  it("10 MB を超えるレポートは、ないのと同じ", async () => {
    const { value } = await load({
      changes: [{ status: "M", path: "a.py" }],
      branch: { "coverage.xml": cobertura("a.py", "0.5") + " ".repeat(MAX_REPORT_CHARS) },
    });
    expect(value.unavailable).toContainEqual({ language: "python", metric: "coverage" });
  });
  it("ちょうど 10 MB のレポートは、読む", async () => {
    const head = cobertura("a.py", "0.5");
    const { value } = await load({
      changes: [{ status: "M", path: "a.py" }],
      branch: { "coverage.xml": head + " ".repeat(MAX_REPORT_CHARS - head.length) },
    });
    expect(value.files[0]?.metrics.coverage.head).toBe(50);
  });
  it("レポートがない言語と指標は、unavailable に、言語と指標の順で並べる。数字は null", async () => {
    const { value } = await load({
      changes: [
        { status: "A", path: "a.py" },
        { status: "A", path: "b.ts" },
      ],
      branch: { "radon.json": radon("a.py", 3) },
    });
    expect(value.unavailable).toEqual([
      { language: "python", metric: "coverage" },
      { language: "python", metric: "duplication" },
      { language: "python", metric: "lint" },
      { language: "typescript", metric: "coverage" },
      { language: "typescript", metric: "complexity" },
      { language: "typescript", metric: "duplication" },
      { language: "typescript", metric: "lint" },
    ]);
    expect(value.files.map((f) => f.metrics.coverage.head)).toEqual([null, null]);
  });
  it("変更したファイルがない言語は、unavailable に入れない", async () => {
    const { value } = await load({ changes: [{ status: "M", path: "a.py" }] });
    expect(value.unavailable).toEqual([
      { language: "python", metric: "coverage" },
      { language: "python", metric: "complexity" },
      { language: "python", metric: "duplication" },
      { language: "python", metric: "lint" },
    ]);
  });
  it("レポートはあるが、そのファイルの数字がないときは、null で、unavailable に入れない", async () => {
    const { value } = await load({
      changes: [{ status: "M", path: "a.py" }],
      branch: {
        "coverage.xml": cobertura("other.py", "0.5"),
        "radon.json": radon("other.py", 2),
        "jscpd-report.json": jscpd({ "other.py": 1 }),
        "ruff.json": ruff({ "other.py": 1 }),
      },
    });
    expect(value.unavailable).toEqual([]);
    expect(value.files[0]?.metrics).toMatchObject({
      coverage: { head: null, base: null },
      complexity: { head: null, base: null },
      duplication: { head: null, base: null },
    });
  });
  it("基準のレポートの数字は、基準が読めないときや、ファイルがないとき null", async () => {
    const { value } = await load({
      changes: [
        { status: "M", path: "a.py" },
        { status: "A", path: "new.py" },
      ],
      branch: {
        "coverage.xml": cobertura("a.py", "0.8").replace(
          "</coverage>",
          '<class filename="new.py" line-rate="1"/></coverage>',
        ),
      },
      base: { "coverage.xml": cobertura("a.py", "0.6") },
    });
    expect(value.files.map((f) => f.metrics.coverage)).toEqual([
      { head: 80, base: 60 },
      { head: 100, base: null },
    ]);
  });
  it("基準のレポートを、基準から分かれたところのファイルから、ブランチ名つきで読む", async () => {
    const { reads } = await load({ changes: [{ status: "M", path: "a.py" }] });
    expect(reads).toContain("base:main:feature/x:coverage.xml");
  });
  it("2 つの言語のファイルが 1 つのレポートにあっても、言語ごとに結びつける", async () => {
    const { value } = await load({
      changes: [
        { status: "M", path: "src/a.py" },
        { status: "M", path: "src/a.ts" },
      ],
      branch: { "lizard.csv": "1,3,1,1,1,l,src/a.py,f,f,1,1\n1,8,1,1,1,l,src/a.ts,f,f,1,1\n" },
    });
    expect(value.files.map((f) => [f.language, f.metrics.complexity.head])).toEqual([
      ["python", 3],
      ["typescript", 8],
    ]);
  });
  it("削除、対応しない言語、文字でないファイル、秘密のファイルは、含めない", async () => {
    const { value } = await load({
      changes: [
        { status: "D", path: "gone.py" },
        { status: "M", path: "README.md" },
        { status: "A", path: "pic.py", binary: true },
        { status: "A", path: "id_rsa.py" },
        { status: "A", path: "dir/id_ed25519.ts" },
        { status: "M", path: "ok.tsx" },
      ],
    });
    expect(value.files.map((f) => f.path)).toEqual(["ok.tsx"]);
    expect(new Set(value.unavailable.map((u) => u.language))).toEqual(new Set(["typescript"]));
  });
  it("パスの順に返す", async () => {
    const { value } = await load({
      changes: [
        { status: "M", path: "z.py" },
        { status: "M", path: "a/b.py" },
        { status: "M", path: "a.py" },
      ],
    });
    expect(value.files.map((f) => f.path)).toEqual(["a.py", "a/b.py", "z.py"]);
  });
  it("300 を超えるときは、先頭から 300 を返し、省いたことを伝える", async () => {
    const many = Array.from({ length: MAX_FILES + 1 }, (_, i) => ({
      status: "M" as const,
      path: `f${String(i).padStart(4, "0")}.py`,
    }));
    const over = await load({ changes: many });
    expect(over.value.files).toHaveLength(MAX_FILES);
    expect(over.value.notes.truncated).toBe(true);
    const exact = await load({ changes: many.slice(0, MAX_FILES) });
    expect(exact.value.files).toHaveLength(MAX_FILES);
    expect(exact.value.notes.truncated).toBe(false);
  });
  it("一覧にないブランチは unknown-branch", async () => {
    const { git, work } = setup({ changes: [] });
    expect(await loadMetrics(git, work, "nope")).toEqual({ ok: false, error: "unknown-branch" });
  });
  it("基準がない、ブランチがないときは、空の答え", async () => {
    const { git, work } = setup({ changes: [] });
    const noBase = await loadMetrics(
      { ...git, listBranches: () => Promise.resolve(["x"]) },
      work,
      undefined,
    );
    expect(noBase).toEqual({
      ok: true,
      value: {
        branch: "x",
        base: null,
        files: [],
        unavailable: [],
        freshness: [],
        notes: { truncated: false },
      },
    });
    const none = await loadMetrics(
      { ...git, listBranches: () => Promise.resolve([]) },
      work,
      undefined,
    );
    expect(none).toEqual({
      ok: true,
      value: {
        branch: null,
        base: null,
        files: [],
        unavailable: [],
        freshness: [],
        notes: { truncated: false },
      },
    });
  });
  it("git の失敗は、そのまま投げる(サーバーが、中身を含めず 500 にする)", async () => {
    const { git, work } = setup({ changes: [{ status: "M", path: "a.py" }] });
    const failing = { ...git, readBranchFile: () => Promise.reject(new Error("x")) };
    await expect(loadMetrics(failing, work, undefined)).rejects.toThrow("x");
  });
  it("100 ファイルの変更を、3 秒以内に返す(SC-003)", async () => {
    const changes = Array.from({ length: 100 }, (_, i) => ({
      status: "M" as const,
      path: `pkg/m${String(i)}.py`,
    }));
    const rows = changes.map((c) => `<class filename="${c.path}" line-rate="0.5"/>`).join("");
    const started = Date.now();
    const { value } = await load({
      changes,
      branch: { "coverage.xml": `<coverage>${rows}</coverage>` },
      base: { "coverage.xml": `<coverage>${rows}</coverage>` },
    });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(value.files.every((f) => f.metrics.coverage.head === 50)).toBe(true);
  });
});

describe("metric-catalog", () => {
  it("拡張子から、言語を決める(大文字も)。対応しなければ null", () => {
    expect(languageOfPath("a.py")).toBe("python");
    expect(languageOfPath("x/y/A.PY")).toBe("python");
    for (const ext of ["ts", "tsx", "mts", "cts"]) {
      expect(languageOfPath(`a.${ext}`)).toBe("typescript");
    }
    for (const path of ["a.js", "a", "a.pyc", ".py.txt", "dir.py/file", "a.d"]) {
      expect(languageOfPath(path)).toBeNull();
    }
    expect(languageOfPath(".py")).toBe("python");
  });
  it("探すパスは、リポジトリの中の相対パスで、読み取りが 1 つ以上ある", () => {
    expect(SOURCES.length).toBe(8);
    for (const s of SOURCES) {
      expect(s.paths.length).toBeGreaterThan(0);
      expect(s.parsers.length).toBeGreaterThan(0);
      for (const p of s.paths) {
        expect(p.startsWith("/")).toBe(false);
        expect(p.includes("..")).toBe(false);
      }
    }
  });
  it("言語と指標の組は、重ならない", () => {
    const keys = SOURCES.map((s) => `${s.language}:${s.metric}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

const jscpd = (rows: Record<string, number>): string =>
  JSON.stringify({
    statistics: {
      formats: {
        python: {
          sources: Object.fromEntries(
            Object.entries(rows)
              .filter(([path]) => path.endsWith(".py"))
              .map(([path, percentage]) => [path, { percentage }]),
          ),
        },
        typescript: {
          sources: Object.fromEntries(
            Object.entries(rows)
              .filter(([path]) => path.endsWith(".ts"))
              .map(([path, percentage]) => [path, { percentage }]),
          ),
        },
      },
    },
  });
const ruff = (rows: Record<string, number>): string =>
  JSON.stringify(
    Object.entries(rows).flatMap(([filename, n]) =>
      Array.from({ length: n }, () => ({ code: "E501", filename: `/repo/${filename}` })),
    ),
  );
const eslintLint = (rows: Record<string, number>): string =>
  JSON.stringify(
    Object.entries(rows).map(([path, n]) => ({
      filePath: `/repo/${path}`,
      messages: Array.from({ length: n }, () => ({ ruleId: "eqeqeq", severity: 2 })),
    })),
  );

describe("重複コード", () => {
  it("jscpd のレポートから、ファイルごとに、先頭と基準の割合を返す。Python と TypeScript で同じレポートを使う", async () => {
    const { value } = await load({
      changes: [
        { status: "M", path: "lib/a.py" },
        { status: "M", path: "src/b.ts" },
        { status: "A", path: "lib/new.py" },
      ],
      branch: { "jscpd-report.json": jscpd({ "lib/a.py": 6.25, "src/b.ts": 1, "lib/new.py": 8 }) },
      base: { "jscpd-report.json": jscpd({ "lib/a.py": 4.8, "src/b.ts": 1 }) },
    });
    const dup = Object.fromEntries(value.files.map((f) => [f.path, f.metrics.duplication]));
    expect(dup).toEqual({
      "lib/a.py": { head: 6.3, base: 4.8 },
      "src/b.ts": { head: 1, base: 1 },
      "lib/new.py": { head: 8, base: null },
    });
    expect(value.unavailable.filter((u) => u.metric === "duplication")).toEqual([]);
  });
  it("探すパスを順に読む(reports/、report/ も)", async () => {
    for (const path of ["reports/jscpd-report.json", "report/jscpd-report.json"]) {
      const { value } = await load({
        changes: [{ status: "M", path: "lib/a.py" }],
        branch: { [path]: jscpd({ "lib/a.py": 7 }) },
      });
      expect(value.files[0]?.metrics.duplication.head).toBe(7);
    }
  });
  it("レポートがない言語は unavailable。行がないファイルは null(unavailable ではない)", async () => {
    const none = await load({ changes: [{ status: "M", path: "lib/a.py" }] });
    expect(none.value.unavailable).toContainEqual({ language: "python", metric: "duplication" });
    expect(none.value.files[0]?.metrics.duplication).toEqual({ head: null, base: null });
    const other = await load({
      changes: [{ status: "M", path: "lib/a.py" }],
      branch: { "jscpd-report.json": jscpd({ "lib/other.py": 3 }) },
    });
    expect(other.value.unavailable).not.toContainEqual({
      language: "python",
      metric: "duplication",
    });
    expect(other.value.files[0]?.metrics.duplication.head).toBeNull();
  });
});

describe("リント", () => {
  it("ruff(Python)は、行のないファイルを 0 にする。ESLint(TypeScript)は、行がなければ null", async () => {
    const { value } = await load({
      changes: [
        { status: "M", path: "lib/a.py" },
        { status: "M", path: "lib/fixed.py" },
        { status: "M", path: "src/b.ts" },
        { status: "M", path: "src/c.ts" },
      ],
      branch: {
        "ruff.json": ruff({ "lib/a.py": 3 }),
        "eslint-lint.json": eslintLint({ "src/b.ts": 2 }),
      },
      base: {
        "ruff.json": ruff({ "lib/a.py": 5, "lib/fixed.py": 2 }),
        "eslint-lint.json": eslintLint({ "src/b.ts": 2 }),
      },
    });
    const lint = Object.fromEntries(value.files.map((f) => [f.path, f.metrics.lint]));
    expect(lint).toEqual({
      "lib/a.py": { head: 3, base: 5 },
      "lib/fixed.py": { head: 0, base: 2 },
      "src/b.ts": { head: 2, base: 2 },
      "src/c.ts": { head: null, base: null },
    });
  });
  it("追加したファイルの基準は、ruff でも null(基準のレポートに行がなくても、0 にしない)", async () => {
    const { value } = await load({
      changes: [{ status: "A", path: "lib/new.py" }],
      branch: { "ruff.json": ruff({ "lib/new.py": 2 }) },
      base: { "ruff.json": ruff({ "lib/other.py": 1 }) },
    });
    expect(value.files[0]?.metrics.lint).toEqual({ head: 2, base: null });
  });
  it("基準のレポートがなければ、基準は null(0 にしない)", async () => {
    const { value } = await load({
      changes: [{ status: "M", path: "lib/a.py" }],
      branch: { "ruff.json": ruff({ "lib/a.py": 1 }) },
    });
    expect(value.files[0]?.metrics.lint).toEqual({ head: 1, base: null });
  });
  it("空の ruff のレポートは、指摘が 0 件。ESLint の複雑度の規則は、数えない", async () => {
    const empty = await load({
      changes: [{ status: "M", path: "lib/a.py" }],
      branch: { "ruff.json": "[]" },
    });
    expect(empty.value.files[0]?.metrics.lint.head).toBe(0);
    expect(empty.value.unavailable).not.toContainEqual({ language: "python", metric: "lint" });
    const { value } = await load({
      changes: [{ status: "M", path: "src/b.ts" }],
      branch: {
        "eslint.json": JSON.stringify([
          {
            filePath: "/repo/src/b.ts",
            messages: [{ ruleId: "complexity", message: "complexity of 12" }, { ruleId: "eqeqeq" }],
          },
        ]),
      },
    });
    expect(value.files[0]?.metrics.lint.head).toBe(1);
    expect(value.files[0]?.metrics.complexity.head).toBe(12);
  });
  it("レポートがないときは、言語ごとに unavailable", async () => {
    const { value } = await load({
      changes: [
        { status: "M", path: "lib/a.py" },
        { status: "M", path: "src/b.ts" },
      ],
    });
    expect(value.unavailable).toEqual([
      { language: "python", metric: "coverage" },
      { language: "python", metric: "complexity" },
      { language: "python", metric: "duplication" },
      { language: "python", metric: "lint" },
      { language: "typescript", metric: "coverage" },
      { language: "typescript", metric: "complexity" },
      { language: "typescript", metric: "duplication" },
      { language: "typescript", metric: "lint" },
    ]);
  });
  it("別の言語のレポート(ESLint の JSON を ruff の場所に)は、読めない", async () => {
    const { value } = await load({
      changes: [{ status: "M", path: "lib/a.py" }],
      branch: { "ruff.json": eslintLint({ "lib/a.py": 1 }) },
    });
    expect(value.unavailable).toContainEqual({ language: "python", metric: "lint" });
  });
});

describe("TODO", () => {
  it("先頭と基準の、コミット済みの文字から数える。作業中のフォルダーは読まない", async () => {
    const { value, reads } = await load({
      changes: [
        { status: "M", path: "lib/a.py" },
        { status: "A", path: "lib/new.py" },
        { status: "M", path: "src/same.ts" },
      ],
      branch: {
        "lib/a.py": "# TODO a\n# FIXME b\n# hack c\n",
        "lib/new.py": "# XXX\n# todo\n",
        "src/same.ts": "// TODO x\n",
      },
      base: { "lib/a.py": "# TODO a\n", "src/same.ts": "// TODO y\n" },
      work: { "lib/a.py": "# TODO TODO TODO TODO" },
    });
    expect(Object.fromEntries(value.files.map((f) => [f.path, f.metrics.todo]))).toEqual({
      "lib/a.py": { head: 3, base: 1 },
      "lib/new.py": { head: 2, base: 0 },
      "src/same.ts": { head: 1, base: 1 },
    });
    expect(reads.some((r) => r === "work:lib/a.py")).toBe(false);
    // 追加したファイルの基準は、読まない
    expect(reads.some((r) => r.endsWith(":lib/new.py") && r.startsWith("base:"))).toBe(false);
  });
  it("読めない(ファイルがない、1 MB 超、NUL を含む)ときは null。unavailable には入らない", async () => {
    const { value } = await load({
      changes: [
        { status: "M", path: "lib/missing.py" },
        { status: "M", path: "lib/big.py" },
        { status: "M", path: "lib/bin.py" },
      ],
      branch: { "lib/big.py": "a".repeat(1_000_001), "lib/bin.py": "TODO\0" },
      base: { "lib/big.py": "x", "lib/bin.py": "x" },
    });
    expect(value.files.map((f) => f.metrics.todo)).toEqual([
      { head: null, base: 0 },
      { head: null, base: 0 },
      { head: null, base: null },
    ]);
    expect(value.unavailable.some((u) => (u.metric as string) === "todo")).toBe(false);
  });
  it("当たった文字の周りの文は、応答に出ない", async () => {
    const { value } = await load({
      changes: [{ status: "M", path: "lib/a.py" }],
      branch: { "lib/a.py": "# TODO: rotate password=hunter2\n" },
      base: { "lib/a.py": "" },
    });
    expect(JSON.stringify(value)).not.toContain("hunter2");
  });
  it("100 ファイルの変更を、3 秒以内に返す(FR-012)", async () => {
    const changes = Array.from({ length: 100 }, (_, i) => ({
      status: "M" as const,
      path: `pkg/t${String(i)}.py`,
    }));
    const texts = Object.fromEntries(changes.map((c) => [c.path, "# TODO\n".repeat(100)]));
    const started = Date.now();
    const { value } = await load({ changes, branch: texts, base: texts });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(value.files.every((f) => f.metrics.todo.head === 100)).toBe(true);
  });
});

describe("削除したファイルの TODO", () => {
  it("基準の TODO が 1 以上の、削除したファイルだけ含める。head は 0、ほかの指標は null、status は deleted", async () => {
    const { value } = await load({
      changes: [
        { status: "D", path: "lib/gone.py" },
        { status: "D", path: "lib/clean.py" },
        { status: "D", path: "src/gone.ts" },
        { status: "M", path: "lib/kept.py" },
      ],
      branch: { "lib/kept.py": "# TODO\n" },
      base: {
        "lib/gone.py": "# TODO a\n# FIXME b\n",
        "lib/clean.py": "x = 1\n",
        "src/gone.ts": "// xxx\n",
        "lib/kept.py": "",
      },
    });
    expect(value.files.map((f) => [f.path, f.status])).toEqual([
      ["lib/gone.py", "deleted"],
      ["lib/kept.py", "modified"],
      ["src/gone.ts", "deleted"],
    ]);
    const gone = value.files[0];
    expect(gone?.metrics).toEqual({
      coverage: { head: null, base: null },
      complexity: { head: null, base: null },
      duplication: { head: null, base: null },
      lint: { head: null, base: null },
      todo: { head: 0, base: 2 },
    });
    expect(gone?.language).toBe("python");
  });
  it("status は、追加と更新も返す", async () => {
    const { value } = await load({
      changes: [
        { status: "A", path: "a.py" },
        { status: "M", path: "b.py" },
      ],
    });
    expect(value.files.map((f) => f.status)).toEqual(["added", "modified"]);
  });
  it("削除したファイルの、先頭は読まない。読めない(null)ものと、鍵のファイルは含めない", async () => {
    const { value, reads } = await load({
      changes: [
        { status: "D", path: "lib/missing.py" },
        { status: "D", path: "lib/id_rsa.py" },
        { status: "D", path: "lib/bin.py" },
        { status: "D", path: "lib/gone.py" },
      ],
      base: { "lib/bin.py": "TODO\0", "lib/id_rsa.py": "TODO", "lib/gone.py": "TODO" },
    });
    expect(value.files.map((f) => f.path)).toEqual(["lib/gone.py"]);
    expect(reads.some((r) => r.startsWith("branch:") && r.endsWith(":lib/gone.py"))).toBe(false);
  });
  it("削除したファイルしかない言語は、unavailable に入れない", async () => {
    const { value } = await load({
      changes: [
        { status: "D", path: "lib/gone.py" },
        { status: "M", path: "src/b.ts" },
      ],
      base: { "lib/gone.py": "TODO" },
    });
    expect(new Set(value.unavailable.map((u) => u.language))).toEqual(new Set(["typescript"]));
    expect(value.files.map((f) => f.path)).toEqual(["lib/gone.py", "src/b.ts"]);
  });
  it("削除したファイルがあるブランチで、レポートを読む言語の数字は、変わらない", async () => {
    const { value } = await load({
      changes: [
        { status: "D", path: "lib/gone.py" },
        { status: "M", path: "lib/a.py" },
      ],
      branch: { "ruff.json": ruff({ "lib/a.py": 1 }) },
      base: { "lib/gone.py": "TODO" },
    });
    expect(value.files.find((f) => f.path === "lib/a.py")?.metrics.lint.head).toBe(1);
    // 削除したファイルは、ruff の「行がなければ 0」にも当てはめない
    expect(value.files.find((f) => f.path === "lib/gone.py")?.metrics.lint).toEqual({
      head: null,
      base: null,
    });
  });
});
