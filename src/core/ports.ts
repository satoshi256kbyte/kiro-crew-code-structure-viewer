// 対象のリポジトリを読む口。実装は src/adapters/git.ts(constitution I)。
// 引数のブランチ名は、手元のブランチの一覧にあるものだけを渡す(src/core/change-tree-service.ts が守る)。
export interface GitPort {
  /** 手元のブランチ(`refs/heads`)の名前。 */
  listBranches(): Promise<string[]>;
  /** HEAD が指すブランチ。特定のコミットを指すときは null。 */
  currentBranch(): Promise<string | null>;
  /** `origin/HEAD` が指すブランチ(`origin/` を外した名前)。なければ null。 */
  originHead(): Promise<string | null>;
  /** 基準から分かれたところと、ブランチの先頭との差。`-z` の出力を、そのまま返す。 */
  diff(base: string, branch: string): Promise<{ nameStatus: string; numstat: string }>;
  /**
   * 1 つのファイルの差分(`git diff` の出力)。前後の行を十分に付けて、ファイル全体に変更の印が付いた形で返す。
   * パスは、変更の一覧にあるものだけを渡す(src/core/file-diff-service.ts が守る)。
   */
  fileDiff(base: string, branch: string, path: string): Promise<string>;
}
