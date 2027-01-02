// 成果物の鮮度の案内のテスト用の、リポジトリの中身(test/fixtures/change-tree.ts から呼ぶ)。テストのコードだけが使う。
//
// main にある、重複コード、リントのレポート(jscpd-report.json、ruff.json、eslint-lint.json)は、どのブランチでも、最初に消す。
// コミットの時刻は、決まった過去の日付にする(2020-01-01 の 08:00 と 10:00 と 10:02)。
// 対象のブランチは、作業中のフォルダーで開かれていないので、コミットの時刻で比べる(作業中のフォルダーの更新時刻は、ユニットテストで確かめる)。
//
// feature/fresh-stale : Python のカバレッジ(coverage.xml、08:00)が、lib/fs.py(10:00)より前。
//                       TypeScript のカバレッジ(coverage/lcov.info、10:00)は、src/fs.ts(08:00)より後(新しい)
// feature/fresh-skew  : coverage.xml(10:00)と lib/sk.py(10:02)。許す幅(5 分)の内
// feature/fresh-notcovered : lib/nc.py(08:00)。新しい coverage.xml(10:00)に、lib/nc.py が入っていない
// feature/fresh-tests : lib/x.py と、そのカバレッジ、複雑度(08:00)。あとから、tests/test_x.py と文書(10:00)
// feature/fresh-docs  : lib/y.py と、そのカバレッジ、複雑度(08:00)。あとから、文書と生成されたファイル(src/gen.d.ts)(10:00)
// feature/fresh-cdk   : fcdk/cdk.json と cdk.out(08:00)。あとから、fcdk/lib/stack.ts(10:00)
type Write = (dir: string, path: string, content: string | Buffer) => void;
type Git = (dir: string, ...args: string[]) => string;

const AT = {
  early: "2020-01-01T08:00:00Z",
  late: "2020-01-01T10:00:00Z",
  lateSkew: "2020-01-01T10:02:00Z",
} as const;

const coverageXml = (...paths: string[]): string =>
  `<coverage>${paths.map((p) => `<class filename="${p}" line-rate="0.5"/>`).join("")}</coverage>`;
const lcov = (path: string): string => `SF:${path}\nLF:10\nLH:5\nend_of_record\n`;
const radon = (path: string): string =>
  JSON.stringify({ [path]: [{ type: "function", complexity: 3 }] });
const TEMPLATE = JSON.stringify({
  Resources: {
    Queue: { Type: "AWS::SQS::Queue", Metadata: { "aws:cdk:path": "S/Queue/Resource" } },
  },
});

export function addFreshnessBranches(dir: string, put: Write, git: Git): void {
  const commitAt = (iso: string, message: string): void => {
    git(dir, "add", "-A");
    const before = { a: process.env["GIT_AUTHOR_DATE"], c: process.env["GIT_COMMITTER_DATE"] };
    process.env["GIT_AUTHOR_DATE"] = iso;
    process.env["GIT_COMMITTER_DATE"] = iso;
    try {
      git(dir, "commit", "-q", "-m", message);
    } finally {
      if (before.a === undefined) delete process.env["GIT_AUTHOR_DATE"];
      else process.env["GIT_AUTHOR_DATE"] = before.a;
      if (before.c === undefined) delete process.env["GIT_COMMITTER_DATE"];
      else process.env["GIT_COMMITTER_DATE"] = before.c;
    }
  };
  const start = (name: string): void => {
    git(dir, "checkout", "-q", "-b", name, "main");
    // main にある、重複コードとリントのレポートは、外す(この機能の確かめに混ざらないよう、「未取得」にする)
    git(dir, "rm", "-q", "jscpd-report.json", "ruff.json", "eslint-lint.json");
  };

  start("feature/fresh-stale");
  put(dir, "coverage.xml", coverageXml("lib/fs.py"));
  put(dir, "src/fs.ts", "export const fs = 1;\n");
  commitAt(AT.early, "fresh-stale: report and ts source");
  put(dir, "lib/fs.py", "fs = 1\n");
  put(dir, "coverage/lcov.info", lcov("src/fs.ts"));
  commitAt(AT.late, "fresh-stale: py source and ts report");

  start("feature/fresh-skew");
  put(dir, "coverage.xml", coverageXml("lib/sk.py"));
  commitAt(AT.late, "fresh-skew: report");
  put(dir, "lib/sk.py", "sk = 1\n");
  commitAt(AT.lateSkew, "fresh-skew: source");

  start("feature/fresh-notcovered");
  put(dir, "lib/nc.py", "nc = 1\n");
  commitAt(AT.early, "fresh-notcovered: source");
  put(dir, "coverage.xml", coverageXml("lib/other.py"));
  commitAt(AT.late, "fresh-notcovered: report");

  start("feature/fresh-tests");
  put(dir, "lib/x.py", "x = 1\n");
  put(dir, "coverage.xml", coverageXml("lib/x.py", "tests/test_x.py"));
  put(dir, "radon.json", radon("lib/x.py"));
  commitAt(AT.early, "fresh-tests: source and reports");
  put(dir, "tests/test_x.py", "def test_x():\n    assert True\n");
  put(dir, "docs/note.md", "# note\n");
  commitAt(AT.late, "fresh-tests: tests and docs");

  start("feature/fresh-docs");
  put(dir, "lib/y.py", "y = 1\n");
  put(dir, "coverage.xml", coverageXml("lib/y.py"));
  put(dir, "radon.json", radon("lib/y.py"));
  commitAt(AT.early, "fresh-docs: source and reports");
  put(dir, "docs/note.md", "# note\n");
  put(dir, "src/gen.d.ts", "export declare const g: number;\n");
  commitAt(AT.late, "fresh-docs: docs and generated");

  start("feature/fresh-cdk");
  put(dir, "fcdk/cdk.json", "{}\n");
  put(dir, "fcdk/cdk.out/S.template.json", TEMPLATE);
  commitAt(AT.early, "fresh-cdk: out");
  put(dir, "fcdk/lib/stack.ts", "export const stack = 1;\n");
  commitAt(AT.late, "fresh-cdk: source");
}
