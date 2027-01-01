// 変更ツリーのテスト用の、小さな git リポジトリを作る。テストのコードだけが使う(製品のコードは、対象に書かない)。
//
// main        : README.md、src/app.ts、src/old.ts、docs/guide.md の後に、README.md を変える(3 点の差の確認用)
// feature/tree: main の最初のコミットから。追加、更新、削除、文字でないファイル、.env、日本語のパスを含む(HEAD はここ)
// feature/docs: main の最初のコミットから。docs/guide.md に 1 行足す
// feature/same: main の最初のコミットと同じ内容
// feature/diff: main の最初のコミットから。src/long.txt の離れた 2 か所を変え、`<` と `&` を含むファイルを足す
// feature/classes: main の最初のコミットから。Python と TypeScript のクラスを、追加、更新、削除する(クラス図)
// feature/methods: main の最初のコミットから。メソッドを、追加、更新、削除、名前の変更、場所の移動、22 個のうち後ろ 2 つの更新をする(メソッドの変更表示)
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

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
