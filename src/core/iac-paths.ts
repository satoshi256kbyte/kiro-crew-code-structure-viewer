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
