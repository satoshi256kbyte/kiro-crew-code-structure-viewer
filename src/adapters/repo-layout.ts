// リポジトリの置き方(`.git` と、作業ツリーの記録)を、ファイルとして読むだけ。書かない(constitution I)。
import { constants } from "node:fs";
import { open, readdir, realpath, stat } from "node:fs/promises";
import type { RepoLayoutPort } from "../core/ports";

const MAX_SMALL = 4096;
const MAX_ENTRIES = 100;

export function createRepoLayoutPort(): RepoLayoutPort {
  return {
    async realpath(path) {
      try {
        return await realpath(path);
      } catch {
        return null;
      }
    },
    async kindOf(path) {
      try {
        const info = await stat(path);
        return info.isDirectory() ? "dir" : info.isFile() ? "file" : null;
      } catch {
        return null;
      }
    },
    async readSmall(path) {
      try {
        // 開いたファイルそのものを調べて読む(調べてから読むまでの間の、差し替えを避ける)
        const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
        try {
          const info = await handle.stat();
          if (!info.isFile() || info.size > MAX_SMALL) return null;
          return await handle.readFile("utf8");
        } finally {
          await handle.close();
        }
      } catch {
        return null;
      }
    },
    async listDirs(path) {
      try {
        const entries = await readdir(path, { withFileTypes: true });
        return entries
          .filter((entry) => entry.isDirectory())
          .map((entry) => entry.name)
          .sort()
          .slice(0, MAX_ENTRIES);
      } catch {
        return [];
      }
    },
  };
}
