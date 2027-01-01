// 作業中のフォルダー(編集中のブランチの中身)のファイルを、読むだけ。書かない(constitution I)。
// リポジトリの外のパスは読まない(constitution II)。
import { constants } from "node:fs";
import { open, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { MAX_REPORT_CHARS } from "../core/metric-catalog";
import type { WorkTreePort } from "../core/ports";

export function createWorkTreePort(repo: string): WorkTreePort {
  return {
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
