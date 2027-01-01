// 「読み取り専用の検査」。対象のリポジトリには、読み取りだけをする(constitution I)。
// 書き込みや実行につながる書き方を、CI の専用の手順で止める。書き方の検査(eslint.config.js)とは分けている。
const tseslint = require("typescript-eslint");

const WRITE_FS =
  "^(writeFile|writeFileSync|appendFile|appendFileSync|rm|rmSync|rmdir|rmdirSync|unlink|unlinkSync|rename|renameSync|mkdir|mkdirSync|copyFile|copyFileSync|cp|cpSync|truncate|truncateSync|symlink|symlinkSync|chmod|chmodSync|createWriteStream)$";
const GIT_WRITE =
  "^(add|am|apply|branch|checkout|cherry-pick|clean|clone|commit|fetch|gc|init|merge|mv|pull|push|rebase|reset|restore|revert|rm|stash|switch|tag|worktree)$";

const common = [
  {
    selector: `CallExpression[callee.property.name=/${WRITE_FS}/]`,
    message: "ファイルを書く関数は使えません(constitution I)。",
  },
  {
    selector: `ImportSpecifier[imported.name=/${WRITE_FS}/]`,
    message: "ファイルを書く関数は使えません(constitution I)。",
  },
  {
    selector: `Literal[value=/${GIT_WRITE}/]`,
    message: "git の書き込み系のサブコマンドは使えません(constitution I)。",
  },
];
const noChildProcess = {
  selector: "ImportDeclaration[source.value=/^(node:)?child_process$/]",
  message: "外部コマンドは src/adapters/git.ts だけで起動します(constitution I)。",
};

module.exports = tseslint.config(
  { files: ["src/**/*.ts", "src/**/*.tsx"], languageOptions: { parser: tseslint.parser } },
  {
    files: ["src/**/*.ts"],
    rules: { "no-restricted-syntax": ["error", ...common, noChildProcess] },
  },
  {
    files: ["src/adapters/git.ts"],
    rules: { "no-restricted-syntax": ["error", ...common] },
  },
);
