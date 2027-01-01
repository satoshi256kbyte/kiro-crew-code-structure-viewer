// 指標の残り(重複コード、リント、TODO)のテスト用の、リポジトリの中身(test/fixtures/change-tree.ts から呼ぶ)。テストのコードだけが使う。
//
// 基準(main の最初のコミット)の中身: REST_BASE_FILES と、基準のレポート(jscpd-report.json、ruff.json、eslint-lint.json)
// feature/metrics-rest: 重複コードの増減、リントの増減、TODO の増減、追加、低くて変わらないものを含む(下の表)
// feature/metrics-rest-missing: 重複コードと ruff のレポートを消す(ESLint のレポートは残す)。案内を出す
//
// | ファイル | 重複コード(先頭 / 基準) | リント(先頭 / 基準) | TODO(先頭 / 基準) |
// | --- | --- | --- | --- |
// | lib/rest.py | 6.2 / 4.8 | 3 / 5 | 3 / 1 |
// | lib/fixed.py | 1 / 3.5 | 0(行なし) / 2 | 1 / 1(出さない) |
// | lib/worse.py | 行なし(不明) | 5 / 2 | 0 / 0(出さない) |
// | lib/plain.py | 4 / 4(出さない) | 0 / 0(出さない) | 0 / 0(出さない) |
// | lib/fresh.py(追加) | 8 / 不明 | 1 / 不明 | 2 / 0 |
// | src/rest.ts | 5.5 / 5.5 | 4 / 6 | 0 / 1 |
// | lib/gone_todo.py(削除) | 出さない | 出さない | 0 / 3(▼3) |
// | lib/gone_clean.py(削除) | 出さない | 出さない | 0 / 0(出さない) |
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const REST_BASE_FILES: Readonly<Record<string, string>> = {
  "lib/rest.py": "# TODO: one\nx = 1\n",
  "lib/fixed.py": "# FIXME: keep\ny = 1\n",
  "lib/plain.py": "z = 1\n",
  "lib/worse.py": "v = 1\n",
  "lib/gone_todo.py": "# TODO a\n# FIXME b\n# hack c\nq = 1\n",
  "lib/gone_clean.py": "q = 2\n",
  "src/rest.ts": "// TODO: drop me\nexport const a = 1;\n",
};

const REST_HEAD_FILES: Readonly<Record<string, string>> = {
  "lib/rest.py": "# TODO: one\n# fixme: two\n# Hack: three\nx = 2\n",
  "lib/fixed.py": "# FIXME: keep\ny = 2\n",
  "lib/plain.py": "z = 2\n",
  "lib/worse.py": "v = 2\n",
  "lib/fresh.py": "# XXX: a\n# todo: b\nw = 1\n",
  "src/rest.ts": "export const a = 2;\n",
};

const jscpd = (rows: Readonly<Record<string, number>>): string =>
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

const ruff = (rows: Readonly<Record<string, number>>): string =>
  JSON.stringify(
    Object.entries(rows).flatMap(([path, n]) =>
      Array.from({ length: n }, () => ({ code: "E501", filename: `/work/${path}` })),
    ),
  );

const eslintLint = (rows: Readonly<Record<string, number>>): string =>
  JSON.stringify(
    Object.entries(rows).map(([path, n]) => ({
      filePath: `/work/${path}`,
      // complexity の規則のメッセージは、数えない
      messages: [
        ...Array.from({ length: n }, () => ({ ruleId: "eqeqeq", severity: 2 })),
        { ruleId: "complexity", severity: 1, message: "Function has a complexity of 20." },
      ],
    })),
  );

const BASE_REPORTS: Readonly<Record<string, string>> = {
  "jscpd-report.json": jscpd({
    "lib/rest.py": 4.8,
    "lib/fixed.py": 3.5,
    "lib/plain.py": 4,
    "src/rest.ts": 5.5,
  }),
  "ruff.json": ruff({ "lib/rest.py": 5, "lib/fixed.py": 2, "lib/worse.py": 2 }),
  "eslint-lint.json": eslintLint({ "src/rest.ts": 6 }),
};

const HEAD_REPORTS: Readonly<Record<string, string>> = {
  "jscpd-report.json": jscpd({
    "lib/rest.py": 6.2,
    "lib/fixed.py": 1,
    "lib/plain.py": 4,
    "lib/fresh.py": 8,
    "src/rest.ts": 5.5,
  }),
  "ruff.json": ruff({ "lib/rest.py": 3, "lib/fresh.py": 1, "lib/worse.py": 5 }),
  "eslint-lint.json": eslintLint({ "src/rest.ts": 4 }),
};

type Git = (dir: string, ...args: string[]) => string;

function put(dir: string, path: string, content: string): void {
  const full = join(dir, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

/** 基準のコミットの前に呼ぶ。 */
export function putRestBaseFiles(dir: string): void {
  for (const [path, content] of Object.entries(REST_BASE_FILES)) put(dir, path, content);
  for (const [path, content] of Object.entries(BASE_REPORTS)) put(dir, path, content);
}

/** main を指した状態で呼ぶ。 */
export function addRestBranches(dir: string, git: Git): void {
  git(dir, "checkout", "-q", "-b", "feature/metrics-rest", "main");
  for (const [path, content] of Object.entries(REST_HEAD_FILES)) put(dir, path, content);
  for (const [path, content] of Object.entries(HEAD_REPORTS)) put(dir, path, content);
  git(dir, "rm", "-q", "lib/gone_todo.py", "lib/gone_clean.py");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "metrics-rest");

  git(dir, "checkout", "-q", "-b", "feature/metrics-rest-missing", "main");
  put(dir, "lib/rest.py", REST_HEAD_FILES["lib/rest.py"] ?? "");
  put(dir, "src/rest.ts", REST_HEAD_FILES["src/rest.ts"] ?? "");
  git(dir, "rm", "-q", "jscpd-report.json", "ruff.json");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "metrics-rest-missing");
}
