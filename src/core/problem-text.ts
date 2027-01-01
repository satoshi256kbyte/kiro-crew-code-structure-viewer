// 開けない理由ごとの、画面とツールの結果に出す文(直し方つき)。ソースの中身も、パスも含めない(constitution II)。
import type { Problem } from "./repo-layout";

export const PROBLEM_TEXT: Readonly<Record<Problem, string>> = {
  "not-found": "そのフォルダーはありません。",
  "not-a-repo": "Git のリポジトリではありません。",
  "not-allowed": "登録のときに決めた範囲の外です。許す範囲に、そのフォルダーを足してください。",
  "pointer-not-visible":
    "この作業ツリーの元のリポジトリが、見えません。元のリポジトリと作業ツリーの両方を、同じ場所で見えるようにしてください。",
  "pointer-invalid": "この作業ツリーは、元のリポジトリと、互いに指し合っていません。読みません。",
};
