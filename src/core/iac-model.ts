// IaC の、形式に依存しない形。読み手(src/adapters/hcl-parser.ts、src/core/cfn-read.ts)がこの形を返し、比較、判定、画面は、この形だけを見る。
// CloudFormation と AWS CDK は、同じ形を返す(docs/IaCの判定.md)。ここには、git の起動も、ファイルの読み書きもない。

/** 別のものを指す値(`aws_vpc.main.id`)。添字は落とす。 */
export class HclRef {
  constructor(readonly path: string) {}
}

/** 静的には決められない値(関数、条件、`for`、決められない変数)。式の文字と、その中で指している先を持つ。 */
export class HclUnresolved {
  constructor(
    readonly text: string,
    readonly refs: readonly string[],
  ) {}
}

/** `"a-${x}"` の形の文字。部分は、文字と、値。 */
export class HclTemplate {
  constructor(
    readonly parts: readonly HclValue[],
    readonly text: string,
  ) {}
}

/** 関数の呼び出し。`jsonencode` だけは、中の値として読む。 */
export class HclCall {
  constructor(
    readonly name: string,
    readonly args: readonly HclValue[],
    readonly text: string,
  ) {}
}

export type HclValue =
  | string
  | number
  | boolean
  | null
  | readonly HclValue[]
  | { readonly [key: string]: HclValue }
  | HclRef
  | HclUnresolved
  | HclTemplate
  | HclCall;

export interface HclBody {
  /** 書かれた順。 */
  readonly attrs: readonly { readonly name: string; readonly value: HclValue }[];
  readonly blocks: readonly HclBlock[];
}

export interface HclBlock {
  readonly type: string;
  readonly labels: readonly string[];
  readonly body: HclBody;
}

/** 1 つのファイルの、最上位のブロック。 */
export interface HclDocument {
  readonly blocks: readonly HclBlock[];
}

/** 読み取った値。文字、数、真偽、一覧、対応、参照、未解決だけ(置き換えのあと)。 */
export type IacValue =
  | string
  | number
  | boolean
  | null
  | readonly IacValue[]
  | { readonly [key: string]: IacValue }
  | HclRef
  | HclUnresolved;

/** 図に出す形式。 */
export type IacSource = "terraform" | "cloudformation" | "cdk";
export const IAC_SOURCES: readonly IacSource[] = ["terraform", "cloudformation", "cdk"];

/** CloudFormation のテンプレート(JSON、YAML)を、短い書き方も長い書き方にそろえた、JSON の値。 */
export type TemplateValue =
  | string
  | number
  | boolean
  | null
  | readonly TemplateValue[]
  | { readonly [key: string]: TemplateValue };

/** `macro`: CloudFormation の `Transform`(マクロ、SAM)を使うテンプレート。 */
export type IacNote = "count" | "for-each" | "dynamic" | "unresolved" | "macro";

/** リソース(またはモジュールの呼び出し)1 つ。形式に依存しない。 */
export interface IacResource {
  /** `<フォルダー>/<種類>.<名前>`。フォルダーがリポジトリの直下なら、`<種類>.<名前>`。 */
  readonly id: string;
  readonly type: string;
  readonly name: string;
  readonly kind: "resource" | "module";
  readonly dir: string;
  readonly path: string;
  /** モジュールの `source`。決められないときと、リソースは null。 */
  readonly source: string | null;
  /** `count` が数で書かれているときの数。 */
  readonly count: number | null;
  readonly notes: readonly IacNote[];
  /** 設定。入れ子のブロックは、ブロックの名前で、対応の一覧になる。 */
  readonly config: { readonly [key: string]: IacValue };
  /** 指している先の `id`(同じフォルダーのものだけ)。 */
  readonly refs: readonly string[];
}
