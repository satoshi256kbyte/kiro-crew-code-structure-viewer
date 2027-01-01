// 注意キーワードのテスト用の、リポジトリの中身(test/fixtures/change-tree.ts から呼ぶ)。テストのコードだけが使う。
//
// 基準(main の最初のコミット)の中身: KEYWORD_BASE_FILES
// feature/keywords: subprocess が 1 つ増え、eval が増える(lib/runner.py)、eval が 1 つ減る(src/loader.ts)、同じ(lib/steady.py)、
//   削除(lib/legacy_exec.py)、追加で、5 つのキーワードが当たる(lib/many.py)、対応しない言語(scripts/tool.go)、鍵のファイル(config/server.key)
// feature/nokeywords: 当たりのないファイルだけを変える
// feature/keywords-case: 大文字・小文字が混ざる(lib/mixed.py。基準は、小文字だけ)
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const KEYWORD_BASE_FILES: Readonly<Record<string, string>> = {
  "lib/runner.py": "import subprocess\n\n\ndef run(c):\n    subprocess.run(c)\n",
  "src/loader.ts": "eval(a);\neval(b);\n",
  "lib/steady.py": "import subprocess  # v1\n",
  "lib/legacy_exec.py": "eval(x)\neval(y)\n",
  "lib/clean.py": "x = 1\n",
  "lib/mixed.py": "eval(a)\nselect a from t\n",
};

const KEYWORD_HEAD_FILES: Readonly<Record<string, string>> = {
  "lib/runner.py":
    "import subprocess\n\n\ndef run(c):\n    subprocess.run(c)\n    subprocess.call(c)\n    eval(c)\n",
  "src/loader.ts": "eval(a);\n",
  "lib/steady.py": "import subprocess  # v2\n",
  "lib/many.py": [
    "import os",
    "import pickle",
    "",
    "",
    "def f(x, db):",
    "    eval(x)",
    "    os.system(x)",
    "    pickle.loads(x)",
    '    db.q("SELECT a FROM t")',
    "    return hashlib.md5(x)",
    "",
  ].join("\n"),
  "scripts/tool.go": "eval(x)\n",
  "config/server.key": 'password = "dummy-secret-value"\n',
};

type Git = (dir: string, ...args: string[]) => string;

function put(dir: string, path: string, content: string): void {
  const full = join(dir, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

/** 基準のコミットの前に呼ぶ。 */
export function putKeywordBaseFiles(dir: string): void {
  for (const [path, content] of Object.entries(KEYWORD_BASE_FILES)) put(dir, path, content);
}

/** main を指した状態で呼ぶ。 */
export function addKeywordBranches(dir: string, git: Git): void {
  git(dir, "checkout", "-q", "-b", "feature/keywords", "main");
  for (const [path, content] of Object.entries(KEYWORD_HEAD_FILES)) put(dir, path, content);
  git(dir, "rm", "-q", "lib/legacy_exec.py");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "keywords");

  git(dir, "checkout", "-q", "-b", "feature/nokeywords", "main");
  put(dir, "lib/clean.py", "x = 2\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "nokeywords");

  git(dir, "checkout", "-q", "-b", "feature/keywords-case", "main");
  put(
    dir,
    "lib/mixed.py",
    "eval(a)\nEVAL(b)\nEval(c)\nselect a from t\nSELECT x FROM y\nPrint(1)\nprint(2)\n",
  );
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "keywords-case");
}
