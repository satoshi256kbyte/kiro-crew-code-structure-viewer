// 対象のリポジトリを読む。git の起動は、ここだけ(constitution I)。読み取りのサブコマンドだけを使う。
import { execFile } from "node:child_process";
import type { CommitTimePort, GitPort, TreeListPort } from "../core/ports";

const MAX_OUTPUT = 256 * 1024 * 1024;

interface RunResult {
  readonly stdout: string;
  readonly code: number;
}

/** 失敗の理由に、git の出力(ソースの中身を含みうる)を入れない(constitution II)。 */
export class GitError extends Error {
  constructor(subcommand: string) {
    super(`git ${subcommand} failed`);
    this.name = "GitError";
  }
}

/** `git log` に、一度に渡すパスの数。長すぎる引数を避ける。 */
const TIME_CHUNK = 200;

export function createGitPort(repo: string): GitPort & TreeListPort & CommitTimePort {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_OPTIONAL_LOCKS: "0",
    GIT_TERMINAL_PROMPT: "0",
  };
  delete env["GIT_DIR"];
  delete env["GIT_WORK_TREE"];

  function run(args: readonly string[]): Promise<RunResult> {
    return new Promise((resolve, reject) => {
      // 読み取り専用で渡されたフォルダーは、持ち主が違うことがある。その場合も読めるよう、この呼び出しだけで許す
      const full = ["--no-pager", "--literal-pathspecs", "-c", `safe.directory=${repo}`, ...args];
      execFile(
        "git",
        full,
        { cwd: repo, env, encoding: "utf8", maxBuffer: MAX_OUTPUT },
        (error, stdout) => {
          if (error === null) {
            resolve({ stdout, code: 0 });
          } else if (typeof error.code === "number") {
            resolve({ stdout: "", code: error.code });
          } else {
            reject(new GitError(args[0] ?? ""));
          }
        },
      );
    });
  }

  async function mustRun(args: readonly string[]): Promise<string> {
    const r = await run(args);
    if (r.code !== 0) throw new GitError(args[0] ?? "");
    return r.stdout;
  }

  /** `class` か `interface` のあとに、名前のどれかが書かれているファイルのパス。名前は識別子の形だけが来る(src/core/class-diagram.ts)。 */
  async function grepClassFiles(
    tree: string,
    prefix: string,
    names: readonly string[],
  ): Promise<string[]> {
    if (names.length === 0) return [];
    // 念のため、正規表現の記号は、文字として扱う
    const alternatives = names.map((n) => n.replace(/[\\^$.|?*+()[\]{}]/g, "\\$&")).join("|");
    const r = await run([
      "grep",
      "-l",
      "-z",
      "-I",
      "-w",
      "-E",
      "-e",
      `(class|interface)[[:space:]]+(${alternatives})`,
      tree,
      "--",
    ]);
    // 終了コード 1 は、当たりなし
    if (r.code === 1) return [];
    if (r.code !== 0) throw new GitError("grep");
    return r.stdout
      .split("\0")
      .filter((entry) => entry.startsWith(prefix))
      .map((entry) => entry.slice(prefix.length));
  }

  /** コミットの、すべてのファイルのパス。ファイルの名前は、`-z` で区切る。 */
  async function listFiles(commit: string): Promise<string[]> {
    const out = await mustRun(["ls-tree", "-r", "-z", "--name-only", commit, "--"]);
    return out.split("\0").filter((p) => p !== "");
  }

  return {
    async listBranches() {
      const out = await mustRun([
        "for-each-ref",
        "--format=%(refname:short)",
        "--sort=refname",
        "refs/heads",
      ]);
      return out.split("\n").filter((line) => line !== "");
    },
    async currentBranch() {
      const r = await run(["symbolic-ref", "-q", "--short", "HEAD"]);
      return r.code === 0 ? r.stdout.trim() : null;
    },
    async originHead() {
      const r = await run(["symbolic-ref", "-q", "--short", "refs/remotes/origin/HEAD"]);
      const name = r.stdout.trim();
      return r.code === 0 && name.startsWith("origin/") ? name.slice("origin/".length) : null;
    },
    async diff(base, branch) {
      // 名前は、refs/heads/ を付けて渡す。外部の差分のコマンドと、textconv は、動かさない
      const range = `refs/heads/${base}...refs/heads/${branch}`;
      const common = ["diff", "--no-ext-diff", "--no-textconv", "--no-renames", "-z"];
      const [nameStatus, numstat] = await Promise.all([
        mustRun([...common, "--name-status", range, "--"]),
        mustRun([...common, "--numstat", range, "--"]),
      ]);
      return { nameStatus, numstat };
    },
    async fileDiff(base, branch, path) {
      // 前後の行を十分に付けて、ファイル全体に変更の印が付いた形で読む。パスは -- のあとに置き、パターンとして読ませない
      const range = `refs/heads/${base}...refs/heads/${branch}`;
      return mustRun([
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--no-renames",
        "--unified=1000000",
        range,
        "--",
        path,
      ]);
    },
    async readBranchFile(branch, path) {
      // 中身だけを読む(外部の変換は動かさない)。ファイルがなければ、null
      const r = await run(["cat-file", "blob", `refs/heads/${branch}:${path}`]);
      return r.code === 0 ? r.stdout : null;
    },
    async readBaseFile(base, branch, path) {
      const point = await run(["merge-base", `refs/heads/${base}`, `refs/heads/${branch}`]);
      if (point.code !== 0) return null;
      const r = await run(["cat-file", "blob", `${point.stdout.trim()}:${path}`]);
      return r.code === 0 ? r.stdout : null;
    },
    async listBranchFiles(branch) {
      return listFiles(`refs/heads/${branch}`);
    },
    async listBaseFiles(base, branch) {
      const point = await run(["merge-base", `refs/heads/${base}`, `refs/heads/${branch}`]);
      return point.code === 0 ? listFiles(point.stdout.trim()) : [];
    },
    async lastCommitTime(ref, paths) {
      const chunks: string[][] = [];
      for (let i = 0; i < paths.length; i += TIME_CHUNK)
        chunks.push(paths.slice(i, i + TIME_CHUNK));
      // 1 回の呼び出しが、パスのどれかを最後に変えたコミットの時刻を返す。分けたものは、並べて読み、最大を取る
      const times = await Promise.all(
        chunks.map(async (chunk) => {
          const out = await mustRun([
            "log",
            "-1",
            "--format=%ct",
            `refs/heads/${ref}`,
            "--",
            ...chunk,
          ]);
          const seconds = Number(out.trim());
          return out.trim() !== "" && Number.isFinite(seconds) ? seconds * 1000 : null;
        }),
      );
      const found = times.filter((t): t is number => t !== null);
      return found.length === 0 ? null : Math.max(...found);
    },
    findClassFiles: (branch, names) =>
      grepClassFiles(`refs/heads/${branch}`, `refs/heads/${branch}:`, names),
    async findBaseClassFiles(base, branch, names) {
      if (names.length === 0) return [];
      const point = await run(["merge-base", `refs/heads/${base}`, `refs/heads/${branch}`]);
      if (point.code !== 0) return [];
      const commit = point.stdout.trim();
      return grepClassFiles(commit, `${commit}:`, names);
    },
  };
}
