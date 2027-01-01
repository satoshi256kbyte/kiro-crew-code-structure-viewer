// 変更ツリーのテスト用の、小さな git リポジトリを作る。テストのコードだけが使う(製品のコードは、対象に書かない)。
//
// main        : README.md、src/app.ts、src/old.ts、docs/guide.md の後に、README.md を変える(3 点の差の確認用)
// feature/tree: main の最初のコミットから。追加、更新、削除、文字でないファイル、.env、日本語のパスを含む(HEAD はここ)
// feature/docs: main の最初のコミットから。docs/guide.md に 1 行足す
// feature/same: main の最初のコミットと同じ内容
// feature/diff: main の最初のコミットから。src/long.txt の離れた 2 か所を変え、`<` と `&` を含むファイルを足す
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

export function buildChangeTreeRepo(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q");
  put(dir, "README.md", "# sample\n");
  put(dir, "src/app.ts", "a\nb\nc\n");
  put(dir, "src/old.ts", "x\ny\n");
  put(dir, "docs/guide.md", "g1\ng2\n");
  put(dir, "src/long.txt", longLines().join(""));
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "base");

  git(dir, "checkout", "-q", "-b", "feature/same");
  git(dir, "checkout", "-q", "-b", "feature/docs", "main");
  put(dir, "docs/guide.md", "g1\ng2\ng3\n");
  git(dir, "commit", "-q", "-am", "docs");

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
