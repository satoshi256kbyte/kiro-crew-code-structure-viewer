import { describe, expect, it } from "vitest";
import { createHclParser } from "../../src/adapters/hcl-parser";
import { createTemplateParser } from "../../src/adapters/template-parser";
import { loadIacDiagram } from "../../src/core/iac-diagram-service";
import type {
  CommitTimePort,
  FileTimePort,
  GitPort,
  TreeListPort,
  WorkListPort,
  WorkTreePort,
} from "../../src/core/ports";

const hcl = createHclParser();
const templates = createTemplateParser();
const T = (iso: string): number => Date.parse(`2027-01-02T${iso}Z`);
const NOW = T("12:00:00");
const TEMPLATE = '{"Resources":{"R":{"Type":"AWS::SQS::Queue"}}}';

type Files = Record<string, string>;
interface Repo {
  base: Files;
  head: Files;
  work?: Files;
  current?: string | null;
  mtimes?: Record<string, number>;
  commits?: Record<string, number>;
}

async function run(repo: Repo) {
  const paths = [...new Set([...Object.keys(repo.base), ...Object.keys(repo.head)])].sort();
  const changed = paths.filter((p) => repo.base[p] !== repo.head[p]);
  const status = (p: string): string =>
    repo.base[p] === undefined ? "A" : repo.head[p] === undefined ? "D" : "M";
  const git: GitPort & TreeListPort = {
    listBranches: () => Promise.resolve(["feature/x", "main"]),
    currentBranch: () => Promise.resolve(repo.current === undefined ? "feature/x" : repo.current),
    originHead: () => Promise.resolve(null),
    diff: () =>
      Promise.resolve({
        nameStatus: changed.flatMap((p) => [status(p), p]).join("\0") + "\0",
        numstat: changed.map((p) => `1\t1\t${p}`).join("\0") + "\0",
      }),
    fileDiff: () => Promise.resolve(""),
    readBranchFile: (_b, path) => Promise.resolve(repo.head[path] ?? null),
    readBaseFile: (_b, _br, path) => Promise.resolve(repo.base[path] ?? null),
    findClassFiles: () => Promise.resolve([]),
    findBaseClassFiles: () => Promise.resolve([]),
    listBranchFiles: () => Promise.resolve(Object.keys(repo.head)),
    listBaseFiles: () => Promise.resolve(Object.keys(repo.base)),
  };
  const work: WorkTreePort & WorkListPort = {
    listWorkFiles(dir) {
      const prefix = `${dir}/`;
      return Promise.resolve(
        Object.keys(repo.work ?? {})
          .filter((p) => p.startsWith(prefix) && !p.slice(prefix.length).includes("/"))
          .map((p) => p.slice(prefix.length)),
      );
    },
    readWorkFile: (path) => Promise.resolve(repo.work?.[path] ?? null),
  };
  const fileTimes: FileTimePort = {
    workFileTimes: (ps) =>
      Promise.resolve(
        new Map(
          ps.flatMap((p) => (repo.mtimes?.[p] === undefined ? [] : [[p, repo.mtimes[p]] as const])),
        ),
      ),
  };
  const commitTimes: CommitTimePort = {
    lastCommitTime(_ref, ps) {
      const found = ps.flatMap((p) => (repo.commits?.[p] === undefined ? [] : [repo.commits[p]]));
      return Promise.resolve(found.length === 0 ? null : Math.max(...found));
    },
  };
  const r = await loadIacDiagram(git, git, hcl, undefined, {
    source: "cdk",
    templateParser: templates,
    workTree: work,
    fileTimes,
    commitTimes,
    now: NOW,
  });
  if (!r.ok) throw new Error(r.error);
  return r.value.notes;
}

describe("cdk.out の鮮度(作業中のフォルダー)", () => {
  const repo = (mtimes: Record<string, number>): Repo => ({
    base: {},
    head: {
      "cdk/cdk.json": "{}",
      "cdk/lib/stack.ts": "x",
      "cdk/cdk.out/S.template.json": TEMPLATE,
    },
    work: { "cdk/cdk.json": "{}", "cdk/cdk.out/S.template.json": TEMPLATE },
    mtimes,
  });
  it("テンプレートが、アプリのコードより前なら、知らせる", async () => {
    const notes = await run(
      repo({ "cdk/cdk.out/S.template.json": T("08:00:00"), "cdk/lib/stack.ts": T("10:00:00") }),
    );
    expect(notes.cdkOutStale).toEqual([
      {
        dir: "cdk",
        out: "cdk/cdk.out",
        basis: "modified",
        outAt: "2027-01-02T08:00:00.000Z",
        sourceAt: "2027-01-02T10:00:00.000Z",
        behindSeconds: 7200,
      },
    ]);
  });
  it("新しいとき、許す幅の内のときは、知らせない", async () => {
    expect(
      (
        await run(
          repo({ "cdk/cdk.out/S.template.json": T("10:00:00"), "cdk/lib/stack.ts": T("08:00:00") }),
        )
      ).cdkOutStale,
    ).toEqual([]);
    expect(
      (
        await run(
          repo({ "cdk/cdk.out/S.template.json": T("09:59:30"), "cdk/lib/stack.ts": T("10:00:00") }),
        )
      ).cdkOutStale,
    ).toEqual([]);
  });
  it("時刻が取れないときは、知らせない", async () => {
    expect((await run(repo({}))).cdkOutStale).toEqual([]);
  });
});

describe("cdk.out の鮮度(コミットの時刻)", () => {
  const repo = (commits: Record<string, number>): Repo => ({
    base: {},
    head: {
      "cdk/cdk.json": "{}",
      "cdk/lib/stack.ts": "x",
      "cdk/cdk.out/S.template.json": TEMPLATE,
    },
    commits,
  });
  it("コミットされた cdk.out が、コードのコミットより前なら知らせる", async () => {
    const notes = await run(
      repo({ "cdk/cdk.out/S.template.json": T("08:00:00"), "cdk/lib/stack.ts": T("10:00:00") }),
    );
    expect(notes.cdkOutStale).toEqual([
      expect.objectContaining({ basis: "committed", behindSeconds: 7200 }),
    ]);
  });
  it("同じコミットなら知らせない", async () => {
    const notes = await run(
      repo({ "cdk/cdk.out/S.template.json": T("10:00:00"), "cdk/lib/stack.ts": T("10:00:00") }),
    );
    expect(notes.cdkOutStale).toEqual([]);
  });
  it("アプリの外のコードの変更は、数えない", async () => {
    const r = repo({ "cdk/cdk.out/S.template.json": T("08:00:00"), "other/x.ts": T("11:00:00") });
    r.head["other/x.ts"] = "y";
    expect((await run(r)).cdkOutStale).toEqual([]);
  });
  it("cdk.out が、どこにもないときは、cdkOutMissing だけ", async () => {
    const notes = await run({ base: {}, head: { "cdk/cdk.json": "{}", "cdk/lib/stack.ts": "x" } });
    expect(notes.cdkOutMissing).toEqual(["cdk"]);
    expect(notes.cdkOutStale).toEqual([]);
  });
});
