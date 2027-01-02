// 作業中のフォルダー(編集中のブランチの中身)のファイルを、読むだけ。書かない(constitution I)。
// リポジトリの外のパスは読まない(constitution II)。
import { constants } from "node:fs";
import { open, readdir, realpath, stat } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { MAX_REPORT_CHARS } from "../core/metric-catalog";
import { mapLimit } from "../core/map-limit";
import type { FileTimePort, WorkListPort, WorkTreePort } from "../core/ports";

/** `listWorkFiles` が返す名前の数の上限。 */
const MAX_LISTED = 100;

/** `workFileTimes` で、同時に調べるファイルの数。 */
const TIME_CONCURRENCY = 16;
/** `workFileTimes` で調べるパスの数の上限。 */
const MAX_TIMED = 600;

/** リポジトリの中の、決まった形の相対パスか(空、`..`、絶対パス、`NUL` は断る)。 */
function isSafeRelative(path: string): boolean {
  return !(path.includes("\0") || isAbsolute(path) || path.split("/").includes(".."));
}

/** シンボリックリンクをたどった先が、リポジトリの中か。 */
function isInside(root: string, real: string): boolean {
  const inside = relative(root, real);
  return !(inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside));
}

export function createWorkTreePort(repo: string): WorkTreePort & WorkListPort & FileTimePort {
  return {
    async workFileTimes(paths) {
      const out = new Map<string, number>();
      const unique = [...new Set(paths)]
        .filter((p) => p !== "" && isSafeRelative(p))
        .slice(0, MAX_TIMED);
      let root: string;
      try {
        root = await realpath(repo);
      } catch {
        return out;
      }
      await mapLimit(unique, TIME_CONCURRENCY, async (path) => {
        try {
          // シンボリックリンクをたどった先が、リポジトリの中の、普通のファイルのときだけ
          const real = await realpath(join(root, path));
          if (real === root || !isInside(root, real)) return;
          const info = await stat(real);
          if (info.isFile()) out.set(path, Math.floor(info.mtimeMs));
        } catch {
          // 理由の文に、パスが入りうるので、捨てる(constitution II)
        }
      });
      return out;
    },
    async listWorkFiles(dir) {
      if (dir === "" || !isSafeRelative(dir)) return [];
      try {
        const root = await realpath(repo);
        const real = await realpath(join(root, dir));
        if (!isInside(root, real) || real === root) return [];
        const entries = await readdir(real, { withFileTypes: true });
        return entries
          .filter((e) => e.isFile())
          .map((e) => e.name)
          .sort()
          .slice(0, MAX_LISTED);
      } catch {
        // 理由の文に、パスが入りうるので、捨てる(constitution II)
        return [];
      }
    },
    async readWorkFile(path) {
      if (
        path === "" ||
        path.includes("\0") ||
        isAbsolute(path) ||
        path.split("/").includes("..")
      ) {
        return null;
      }
      try {
        // シンボリックリンクをたどった先が、リポジトリの中のときだけ読む
        const root = await realpath(repo);
        const real = await realpath(join(root, path));
        const inside = relative(root, real);
        if (
          inside === "" ||
          inside === ".." ||
          inside.startsWith(`..${sep}`) ||
          isAbsolute(inside)
        ) {
          return null;
        }
        // 開いたファイルそのものを調べて読む(調べてから読むまでの間の、差し替えを避ける)
        const handle = await open(real, constants.O_RDONLY | constants.O_NONBLOCK);
        try {
          const info = await handle.stat();
          // バイト数は、文字数以上。上限より大きければ、読まない
          if (!info.isFile() || info.size > MAX_REPORT_CHARS) return null;
          return await handle.readFile("utf8");
        } finally {
          await handle.close();
        }
      } catch {
        // 理由の文に、パスや中身が入りうるので、捨てる(constitution II)
        return null;
      }
    },
  };
}
