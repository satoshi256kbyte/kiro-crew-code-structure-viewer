// 変更ツリーのテスト用の、小さな git リポジトリを作る。テストのコードだけが使う(製品のコードは、対象に書かない)。
//
// main        : README.md、src/app.ts、src/old.ts、docs/guide.md の後に、README.md を変える(3 点の差の確認用)
// feature/tree: main の最初のコミットから。追加、更新、削除、文字でないファイル、.env、日本語のパスを含む(HEAD はここ)
// feature/docs: main の最初のコミットから。docs/guide.md に 1 行足す
// feature/same: main の最初のコミットと同じ内容
// feature/diff: main の最初のコミットから。src/long.txt の離れた 2 か所を変え、`<` と `&` を含むファイルを足す
// feature/classes: main の最初のコミットから。Python と TypeScript のクラスを、追加、更新、削除する(クラス図)
// feature/methods: main の最初のコミットから。メソッドを、追加、更新、削除、名前の変更、場所の移動、22 個のうち後ろ 2 つの更新をする(メソッドの変更表示)
// feature/coupling: main の最初のコミットから。クラスの依存(結合度)を、増やす、減らす、そのまま、追加、削除、ファイルの移動をする(結合度の変化)
// feature/metrics: main の最初のコミットから。基準にある指標のレポート(coverage.xml、coverage/lcov.info、radon.json)と、Python、TypeScript のファイルを変える(指標)。
//   TypeScript の複雑度のレポートは、どのコミットにもない
// feature/keywords、feature/nokeywords: 注意キーワード(中身は test/fixtures/keywords.ts)
// feature/metrics-rest、feature/metrics-rest-missing: 指標の残り(中身は test/fixtures/metrics-rest.ts)
// feature/iac、feature/iac-narrow: IaC の構成図(Terraform。中身は test/fixtures/iac.ts)
// feature/fresh-*: 成果物の鮮度の案内(中身は test/fixtures/freshness.ts)
// feature/cfn、feature/cdk、feature/iac-multi、feature/cdk-none、feature/cdk-nobase: CloudFormation と CDK(中身は test/fixtures/iac-cfn.ts)
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { addIacBranches, putIacBaseFiles } from "./iac.ts";
import { addFreshnessBranches } from "./freshness.ts";
import { addIacCfnBranches, putIacCfnBaseFiles } from "./iac-cfn.ts";
import { addKeywordBranches, putKeywordBaseFiles } from "./keywords.ts";
import { addRestBranches, putRestBaseFiles } from "./metrics-rest.ts";

export function git(dir: string, ...args: string[]): string {
  return execFileSync(
    "git",
    [
      "-c",
      "user.name=fixture",
      "-c",
      "user.email=fixture@example.com",
      "-c",
      "commit.gpgsign=false",
      "-c",
      "init.defaultBranch=main",
      ...args,
    ],
    {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
    },
  );
}

function put(dir: string, path: string, content: string | Buffer): void {
  const full = join(dir, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

/** "line 1\n" から "line 30\n" までの 30 行。 */
function longLines(): string[] {
  return Array.from({ length: 30 }, (_, i) => `line ${String(i + 1)}\n`);
}

// メソッドの変更表示の、基準の中身。Shape は、更新、削除、名前の変更、場所だけの移動を試す。Fixed は、変えない
const SHAPES_BASE = [
  "class Shape:",
  "    def area(self):",
  "        return 0",
  "",
  "    def perimeter(self):",
  "        return 0",
  "",
  "    def describe(self):",
  '        return "shape"',
  "",
  "    def old_name(self):",
  "        return 1",
  "",
  "    def first(self):",
  "        return 1",
  "",
  "    def second(self):",
  "        return 2",
  "",
  "",
  "class Fixed:",
  "    def keep(self):",
  "        return 1",
  "",
].join("\n");

const SHAPES_HEAD = [
  "class Shape:",
  "    def area(self):",
  "        return 0",
  "",
  "    def perimeter(self):",
  "        return 2 * 3",
  "",
  "    def new_name(self):",
  "        return 1",
  "",
  "    def second(self):",
  "        return 2",
  "",
  "    def first(self):",
  "        return 1",
  "",
  "    def scale(self):",
  "        return 1",
  "",
  "",
  "class Fixed:",
  "    def keep(self):",
  "        return 1",
  "",
  "",
  "class Circle(Shape):",
  "    def radius(self):",
  "        return 1",
  "",
].join("\n");

const LABELS_BASE =
  "export class ラベル$ {\n  旧$名(): number {\n    return 1;\n  }\n  保つ_値(): number {\n    return 1;\n  }\n  変わる$値(): number {\n    return 1;\n  }\n}\n";
const LABELS_HEAD =
  "export class ラベル$ {\n  新$名(): number {\n    return 1;\n  }\n  保つ_値(): number {\n    return 1;\n  }\n  変わる$値(): number {\n    return 2;\n  }\n}\n";

/** m01 から m22 までの 22 個のメソッド。changed のときは、後ろの 2 つ(m21、m22)の中身を変える。 */
function bigClass(changed: boolean): string {
  const methods = Array.from({ length: 22 }, (_, i) => {
    const n = String(i + 1).padStart(2, "0");
    const value = changed && i >= 20 ? 2 : 1;
    return `  m${n}(): number {\n    return ${String(value)};\n  }\n`;
  });
  return `export class Big {\n${methods.join("")}}\n`;
}

// 指標の、基準の中身。カバレッジは、lib/calc.py が 60%(line-rate)、src/calc.ts が 80%(8/10)。複雑度は、lib/calc.py が最大 3
const CALC_PY_BASE = [
  "class Calculator:",
  "    def add(self, a, b):",
  "        return a + b",
  "",
  "    def classify(self, n):",
  "        if n < 0:",
  '            return "neg"',
  '        return "pos"',
  "",
].join("\n");

const CALC_PY_HEAD = [
  "class Logger:",
  "    def log(self, message):",
  "        return message",
  "",
  "",
  "class Cache:",
  "    def get(self, key):",
  "        return None",
  "",
  "",
  "class Calculator:",
  "    def add(self, a, b):",
  "        Logger()",
  "        Cache()",
  "        return a + b",
  "",
  "    def classify(self, n):",
  "        if n < 0:",
  '            return "neg"',
  "        elif n == 0:",
  '            return "zero"',
  '        return "pos"',
  "",
].join("\n");

const CALC_TS_BASE =
  "export class Summer {\n  total(items: number[]): number {\n    let sum = 0;\n    for (const n of items) sum += n;\n    return sum;\n  }\n}\n";
const CALC_TS_HEAD =
  "export class Summer {\n  total(items: number[]): number {\n    let sum = 0;\n    for (const n of items) sum += n;\n    return sum;\n  }\n\n  mean(items: number[]): number {\n    return items.length === 0 ? 0 : this.total(items) / items.length;\n  }\n}\n";

/** Part1 から Part10 までのクラスと、6 つを使う Hub(結合度 6)、10 を使う Mega(結合度 10)。 */
function hubSource(): string {
  const parts = Array.from({ length: 10 }, (_, i) => `export class Part${String(i + 1)} {}\n`);
  const users = (name: string, count: number): string => {
    const methods = Array.from({ length: count }, (_, i) => {
      const n = String(i + 1);
      return `  p${n}(): Part${n} {\n    return new Part${n}();\n  }\n`;
    });
    return `export class ${name} {\n${methods.join("")}}\n`;
  };
  return `${parts.join("")}\n${users("Hub", 6)}\n${users("Mega", 10)}`;
}

function coverageXml(calcRate: string, extra: string): string {
  return [
    '<?xml version="1.0" ?>',
    `<coverage version="7" line-rate="${calcRate}">`,
    "  <sources>",
    "    <source>.</source>",
    "  </sources>",
    "  <packages>",
    '    <package name="lib">',
    "      <classes>",
    `        <class name="calc.py" filename="lib/calc.py" line-rate="${calcRate}"><lines/></class>`,
    extra,
    "      </classes>",
    "    </package>",
    "  </packages>",
    "</coverage>",
    "",
  ].join("\n");
}

const EXTRA_COVERAGE = `        <class name="extra.py" filename="lib/extra.py" line-rate="0.7"><lines>${Array.from(
  { length: 10 },
  (_, i) => `<line number="${String(i + 1)}" hits="${i < 7 ? "1" : "0"}"/>`,
).join("")}</lines></class>`;

function lcov(hit: number): string {
  return `TN:\nSF:src/calc.ts\nLF:10\nLH:${String(hit)}\nend_of_record\n`;
}

function radon(max: number): string {
  const block = (name: string, complexity: number): object => ({
    type: "method",
    rank: "A",
    name,
    classname: "Calculator",
    lineno: 2,
    endline: 3,
    complexity,
  });
  return JSON.stringify({
    "lib/calc.py": [block("add", 1), block("classify", max)],
  });
}

/** DepA から DepH までの、変更のないクラス。 */
const DEPS_SOURCE = Array.from(
  { length: 8 },
  (_, i) => `export class Dep${String.fromCharCode(65 + i)} {}\n`,
).join("");

/** 名前のクラスが、DepA から順に、count 個を使う(結合度 count)。 */
function usesDeps(name: string, count: number, extra = ""): string {
  const methods = Array.from({ length: count }, (_, i) => {
    const dep = `Dep${String.fromCharCode(65 + i)}`;
    return `  use${dep}(): ${dep} {\n    return new ${dep}();\n  }\n`;
  });
  return `export class ${name} {\n${extra}${methods.join("")}}\n`;
}

export function buildChangeTreeRepo(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q");
  put(dir, "README.md", "# sample\n");
  put(dir, "src/app.ts", "a\nb\nc\n");
  put(dir, "src/old.ts", "x\ny\n");
  put(dir, "docs/guide.md", "g1\ng2\n");
  put(dir, "src/long.txt", longLines().join(""));
  put(
    dir,
    "lib/animals.py",
    'class Animal:\n    def speak(self):\n        return "..."\n\n\nclass Dog(Animal):\n    def bark(self):\n        return "woof"\n',
  );
  put(
    dir,
    "lib/legacy.py",
    "from lib.animals import Animal\n\n\nclass Legacy(Animal):\n    pass\n",
  );
  put(
    dir,
    "src/store.ts",
    'import type { Persist } from "./persist";\n\nexport interface Store extends Persist {\n  save(id: string): void;\n}\n',
  );
  put(dir, "src/persist.ts", "export interface Persist {\n  flush(): void;\n}\n");
  put(dir, "lib/shapes.py", SHAPES_BASE);
  put(dir, "lib/gone.py", "class Gone:\n    def vanish(self):\n        return 1\n");
  put(dir, "src/big.ts", bigClass(false));
  put(dir, "src/labels.ts", LABELS_BASE);
  put(dir, "lib/calc.py", CALC_PY_BASE);
  put(dir, "src/calc.ts", CALC_TS_BASE);
  put(dir, "coverage.xml", coverageXml("0.6", ""));
  put(dir, "coverage/lcov.info", lcov(8));
  put(dir, "radon.json", radon(3));
  put(dir, "src/cp/deps.ts", DEPS_SOURCE);
  put(
    dir,
    "src/cp/grow.ts",
    `${usesDeps("Grow", 5)}\n${usesDeps("Shrink", 4)}\n${usesDeps("Same", 3)}`,
  );
  put(dir, "src/cp/gone.ts", usesDeps("Gone", 2));
  put(dir, "src/cp/old.ts", usesDeps("Moved", 1));
  putKeywordBaseFiles(dir);
  putRestBaseFiles(dir);
  putIacBaseFiles(dir, put);
  putIacCfnBaseFiles(dir, put);
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "base");

  git(dir, "checkout", "-q", "-b", "feature/same");
  git(dir, "checkout", "-q", "-b", "feature/docs", "main");
  put(dir, "docs/guide.md", "g1\ng2\ng3\n");
  git(dir, "commit", "-q", "-am", "docs");

  git(dir, "checkout", "-q", "-b", "feature/classes", "main");
  put(
    dir,
    "lib/animals.py",
    [
      "class Animal:",
      "    def speak(self):",
      '        return "..."',
      "",
      "",
      "class Dog(Animal):",
      "    def bark(self):",
      '        return "woof"',
      "",
      "    def fetch(self):",
      "        return Puppy()",
      "",
      "",
      "class Puppy(Dog):",
      "    def play(self):",
      "        return None",
      "",
    ].join("\n"),
  );
  git(dir, "rm", "-q", "lib/legacy.py");
  put(
    dir,
    "src/order.ts",
    [
      'import type { Store } from "./store";',
      "",
      "export interface Payable {",
      "  pay(): void;",
      "}",
      "",
      "export class Order implements Payable {",
      "  constructor(private store: Store) {}",
      "  pay(): void {",
      '    this.store.save("order");',
      "  }",
      "}",
      "",
      "export class Invoice extends Order {",
      "  total(): number {",
      "    return 1;",
      "  }",
      "}",
      "",
    ].join("\n"),
  );
  put(
    dir,
    "src/symbols.ts",
    "export class 注文$項目 {\n  合計$値(): number {\n    return 1;\n  }\n}\n",
  );
  put(dir, "scripts/run.go", "package main\n");
  put(dir, "assets/pic.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0x02, 0x00]));
  put(dir, ".env", "SECRET=dummy\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "classes");

  git(dir, "checkout", "-q", "-b", "feature/methods", "main");
  put(dir, "lib/shapes.py", SHAPES_HEAD);
  git(dir, "rm", "-q", "lib/gone.py");
  put(dir, "src/big.ts", bigClass(true));
  put(dir, "src/labels.ts", LABELS_HEAD);
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "methods");

  git(dir, "checkout", "-q", "-b", "feature/coupling", "main");
  put(
    dir,
    "src/cp/grow.ts",
    `${usesDeps("Grow", 7)}\n${usesDeps("Shrink", 2)}\n${usesDeps("Same", 3, "  touched(): void {}\n")}`,
  );
  git(dir, "rm", "-q", "src/cp/gone.ts", "src/cp/old.ts");
  put(dir, "src/cp/new.ts", usesDeps("Moved", 1));
  put(dir, "src/cp/brand.ts", usesDeps("Brand", 3));
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "coupling");

  git(dir, "checkout", "-q", "-b", "feature/metrics", "main");
  put(dir, "lib/calc.py", CALC_PY_HEAD);
  put(dir, "lib/extra.py", "class Extra:\n    def run(self):\n        return 1\n");
  put(dir, "src/calc.ts", CALC_TS_HEAD);
  put(dir, "src/hub.ts", hubSource());
  put(dir, "coverage.xml", coverageXml("0.85", EXTRA_COVERAGE));
  put(dir, "coverage/lcov.info", lcov(6));
  put(dir, "radon.json", radon(12));
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "metrics");

  addKeywordBranches(dir, git);
  addRestBranches(dir, git);
  addIacBranches(dir, put, git);
  addIacCfnBranches(dir, put, git);
  addFreshnessBranches(dir, put, git);

  git(dir, "checkout", "-q", "-b", "feature/diff", "main");
  const changed = longLines();
  changed[2] = "line 3 changed\n";
  changed.splice(28, 0, "line 28b\n");
  put(dir, "src/long.txt", changed.join(""));
  put(dir, "docs/markup.txt", "<img src=x onerror=\"document.title='pwned'\">\na & b &amp; c\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "diff");

  git(dir, "checkout", "-q", "-b", "feature/tree", "main");
  put(dir, "src/app.ts", "a\nB\nc\nd\n");
  git(dir, "rm", "-q", "src/old.ts");
  put(dir, "src/new.ts", "1\n2\n3\n4\n");
  put(dir, "assets/logo.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0x02, 0x00]));
  put(dir, ".env", "SECRET=dummy\nTOKEN=dummy\n");
  put(dir, "docs/日本語 ファイル.md", "あ\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "tree");

  git(dir, "checkout", "-q", "main");
  put(dir, "README.md", "# sample\nmain only\n");
  git(dir, "commit", "-q", "-am", "main moves on");
  git(dir, "checkout", "-q", "feature/tree");
}
