// IaC(Terraform)のファイルの、パスの見分け方。ファイルの中身は読まない。

/** 読む Terraform のファイルか(`.tf`、`.tf.json`)。 */
export function isTerraformPath(path: string): boolean {
  return /\.tf(\.json)?$/i.test(path);
}

/**
 * 秘密を含みうるファイルか。状態(`.tfstate`、`.tfstate.backup`)と、変数の値(`.tfvars`、`.tfvars.json`、`.auto.tfvars`)。
 * 読まない(constitution II)。
 */
export function isTerraformSecretPath(path: string): boolean {
  return /\.(tfstate(\..*)?|tfvars(\.json)?)$/i.test(path);
}

/** ファイルのある、フォルダーのパス。リポジトリの直下は空。 */
export function dirOf(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
}

const segmentsOf = (path: string): string[] => path.split("/");
/** テンプレートを探すとき、読まない名前(テンプレートではない、大きなファイル)。 */
const NOT_TEMPLATE_NAMES = new Set([
  "package.json",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "pnpm-lock.yaml",
  "tsconfig.json",
  "cdk.json",
  "cdk.context.json",
]);

/** CloudFormation のテンプレートかもしれないファイルか(拡張子だけ。中身は読まない)。`node_modules` と `cdk.out` の中は、対象にしない。 */
export function isTemplateCandidatePath(path: string): boolean {
  const parts = segmentsOf(path);
  const name = parts[parts.length - 1] ?? "";
  return (
    /\.(json|ya?ml|template)$/i.test(name) &&
    !NOT_TEMPLATE_NAMES.has(name) &&
    !parts.includes("node_modules") &&
    !parts.includes("cdk.out")
  );
}

/** 読み取りにかける前の見分け。文字に `AWSTemplateFormatVersion`、または `Resources` と `AWS::` がある。 */
export function looksLikeTemplate(text: string): boolean {
  return (
    text.includes("AWSTemplateFormatVersion") ||
    (text.includes("Resources") && text.includes("AWS::"))
  );
}

/** `<…>/cdk.out/<名前>.template.json` の、`cdk.out` のパス。そうでなければ null。 */
export function cdkOutDirOfTemplate(path: string): string | null {
  const m = /^((?:.*\/)?cdk\.out)\/[^/]+\.template\.json$/.exec(path);
  return m?.[1] ?? null;
}

/** `cdk.json` か(`node_modules` と `cdk.out` の中は、除く)。 */
export function isCdkJsonPath(path: string): boolean {
  const parts = segmentsOf(path);
  return (
    parts[parts.length - 1] === "cdk.json" &&
    !parts.includes("node_modules") &&
    !parts.includes("cdk.out")
  );
}

/**
 * CDK の出力先(リポジトリの直下からのパス)。`output` は、`cdk.json` の値。
 * 文字で、リポジトリの中の相対パスのときだけ使う。ほかは、`<アプリのフォルダー>/cdk.out`(constitution II)。
 */
export function cdkOutDir(appDir: string, output: unknown): string {
  const fallback = appDir === "" ? "cdk.out" : `${appDir}/cdk.out`;
  if (typeof output !== "string") return fallback;
  const cleaned = output.replace(/^(\.\/)+/, "").replace(/\/+$/, "");
  if (
    cleaned === "" ||
    cleaned.includes("\0") ||
    cleaned.includes("\\") ||
    cleaned.startsWith("/") ||
    cleaned.split("/").some((s) => s === ".." || s === "." || s === "")
  ) {
    return fallback;
  }
  return appDir === "" ? cleaned : `${appDir}/${cleaned}`;
}
