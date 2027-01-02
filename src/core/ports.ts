import type { HclDocument, TemplateValue } from "./iac-model";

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
  /** ブランチの先頭にある、ファイルの文字。ファイルがなければ null。 */
  readBranchFile(branch: string, path: string): Promise<string | null>;
  /** 基準から分かれたところにある、ファイルの文字。ファイルがなければ null。 */
  readBaseFile(base: string, branch: string, path: string): Promise<string | null>;
  /**
   * ブランチの先頭で、`class` か `interface` のあとに、名前のどれかが書かれているファイルのパス。
   * 名前は、識別子の形のものだけを渡す(src/core/class-diagram.ts が守る)。
   */
  findClassFiles(branch: string, names: readonly string[]): Promise<string[]>;
  /**
   * `findClassFiles` の、基準から分かれたところの版。ブランチとの分かれたところがなければ空。
   * 名前は、識別子の形のものだけを渡す(src/core/class-diagram.ts が守る)。
   */
  findBaseClassFiles(base: string, branch: string, names: readonly string[]): Promise<string[]>;
}

/** ファイルの一覧を読む口。実装は src/adapters/git.ts(`git ls-tree`)。読むだけ。引数のブランチ名は、手元のブランチの一覧にあるものだけを渡す。 */
export interface TreeListPort {
  /** ブランチの先頭にある、すべてのファイルのパス。 */
  listBranchFiles(branch: string): Promise<string[]>;
  /** 基準から分かれたところにある、すべてのファイルのパス。分かれたところがなければ空。 */
  listBaseFiles(base: string, branch: string): Promise<string[]>;
}

export type ClassKind = "class" | "interface";

/** クラスの中のメソッド 1 つ。文字そのものは持たない(digest で違いだけを比べる)。 */
export interface ParsedMethod {
  readonly name: string;
  /** メソッドの節の文字の SHA-256。 */
  readonly digest: string;
}

/** ファイルから読み取った、クラス 1 つ。ソースの文字そのものは持たない(digest で違いだけを比べる)。 */
export interface ParsedClass {
  readonly name: string;
  readonly kind: ClassKind;
  /** 継承(実装を含む)している親の名前。 */
  readonly bases: readonly string[];
  /** クラスの中に出てくる、ほかの名前(型、作る、呼ぶ)。重なりを除く。 */
  readonly uses: readonly string[];
  /** 書かれた順。同じ名前が並ぶことがある(オーバーロード)。 */
  readonly methods: readonly ParsedMethod[];
  /** クラスの文字の SHA-256。 */
  readonly digest: string;
}

/** ファイルの文字から、クラスを読み取る口。実装は src/adapters/class-parser.ts。対象のコードは動かさない。 */
export interface ClassParserPort {
  /** パスの言語の名前。対応していなければ null。 */
  languageOf(path: string): string | null;
  /** パスの言語の文法で、文字を読み取る。読み取れなければ null。 */
  parse(path: string, source: string): Promise<ParsedClass[] | null>;
}

/** 作業中のフォルダー(編集中のブランチの中身)のファイルを読む口。実装は src/adapters/work-tree.ts。読むだけで、書かない。 */
export interface WorkTreePort {
  /**
   * リポジトリの直下からの相対パスのファイルの文字。ファイルがない、普通のファイルでない、大きすぎる、
   * リポジトリの外を指すシンボリックリンク、読めないときは null。パスは、決まった一覧のものだけを渡す(src/core/metric-catalog.ts が守る)。
   */
  readWorkFile(path: string): Promise<string | null>;
}

/** 作業中のフォルダーの、フォルダーの直下のファイルの名前を読む口。実装は src/adapters/work-tree.ts。読むだけで、書かない。 */
export interface WorkListPort {
  /**
   * リポジトリの直下からの相対パスのフォルダーの直下の、普通のファイルの名前(100 件まで。名前の順)。
   * フォルダーがない、リポジトリの外を指すシンボリックリンク、読めないときは空。
   */
  listWorkFiles(dir: string): Promise<string[]>;
}

/**
 * リポジトリの置き方(`.git` と、作業ツリーの記録)を、ファイルとして読む口。実装は src/adapters/repo-layout.ts。読むだけで、書かない。
 * パスは、絶対パスだけを渡す。読む文字は、小さなもの(4 KB まで)だけ。
 */
export interface RepoLayoutPort {
  /** シンボリックリンクをたどった先のパス。ないときは null。 */
  realpath(path: string): Promise<string | null>;
  /** フォルダーか、ファイルか。ほかの種類と、ないものは null。 */
  kindOf(path: string): Promise<"dir" | "file" | null>;
  /** 普通のファイルの文字(4 KB まで)。ない、大きすぎる、読めないときは null。 */
  readSmall(path: string): Promise<string | null>;
  /** フォルダーの直下の、フォルダーの名前(100 件まで。名前の順)。読めないときは空。 */
  listDirs(path: string): Promise<string[]>;
}

/** IaC(Terraform)のファイルの文字から、ブロックと値を読み取る口。実装は src/adapters/hcl-parser.ts。対象のコードは動かさない。 */
export interface HclParserPort {
  /** 形が読み取れなければ null。 */
  parse(path: string, source: string): Promise<HclDocument | null>;
}

/**
 * CloudFormation のテンプレート(JSON、YAML)の文字から、値を読み取る口。実装は src/adapters/template-parser.ts。対象のコードは動かさない。
 * YAML の短い書き方(`!Ref` など)は、長い書き方(`{"Ref": ...}`)にそろえて返す。
 */
export interface TemplateParserPort {
  /** 形が読み取れない、未知のタグ、上限(エイリアス、節の数、入れ子)を超えたときは null。 */
  parse(path: string, source: string): TemplateValue | null;
}

/**
 * 作業中のフォルダーのファイルの、更新時刻を読む口。実装は src/adapters/work-tree.ts。読むだけで、書かない。
 * 成果物の鮮度の判定(docs/成果物の鮮度の判定.md)が使う。
 */
export interface FileTimePort {
  /**
   * リポジトリの直下からの相対パスの、普通のファイルの更新時刻(ミリ秒)。
   * ファイルがない、普通のファイルでない、リポジトリの外を指すシンボリックリンク、読めないものは、結果に入れない。
   */
  workFileTimes(paths: readonly string[]): Promise<Map<string, number>>;
}

/** コミットの時刻を読む口。実装は src/adapters/git.ts(読み取りの `git log` だけ)。引数のブランチ名は、手元のブランチの一覧にあるものだけを渡す。 */
export interface CommitTimePort {
  /** ブランチの先頭から見て、パスのどれかを最後に変えたコミットの時刻(ミリ秒)。変えたコミットがなければ null。 */
  lastCommitTime(ref: string, paths: readonly string[]): Promise<number | null>;
}

/** 鮮度の判定に使う口と、時計。口がないものは、その側の判定をしない(知らせない)。 */
export interface FreshnessOptions {
  readonly fileTimes?: FileTimePort | undefined;
  readonly commitTimes?: CommitTimePort | undefined;
  /** いまの時刻(ミリ秒)。テストで固定する。なければ `Date.now()`。 */
  readonly now?: number | undefined;
}
