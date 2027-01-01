import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createWorkTreePort } from "../../src/adapters/work-tree";
import { MAX_REPORT_CHARS } from "../../src/core/metric-catalog";

let dir: string;
let repo: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "rsv-worktree-"));
  repo = join(dir, "repo");
  mkdirSync(join(repo, "coverage"), { recursive: true });
  mkdirSync(join(repo, "folder.xml"));
  writeFileSync(join(repo, "coverage.xml"), "<coverage/>");
  writeFileSync(join(repo, "coverage", "lcov.info"), "日本語\n");
  writeFileSync(join(repo, "..hidden"), "dots");
  writeFileSync(join(repo, "big.txt"), "x".repeat(MAX_REPORT_CHARS + 1));
  writeFileSync(join(repo, "exact.txt"), "y".repeat(MAX_REPORT_CHARS));
  writeFileSync(join(dir, "outside.txt"), "SECRET");
  symlinkSync(join(dir, "outside.txt"), join(repo, "link-out.txt"));
  symlinkSync(join(repo, "coverage.xml"), join(repo, "link-in.xml"));
  symlinkSync(dir, join(repo, "link-dir"));
  symlinkSync(repo, join(dir, "repo-link"));
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("createWorkTreePort", () => {
  it("リポジトリの中の普通のファイルを、文字として読む", async () => {
    const port = createWorkTreePort(repo);
    expect(await port.readWorkFile("coverage.xml")).toBe("<coverage/>");
    expect(await port.readWorkFile("coverage/lcov.info")).toBe("日本語\n");
    expect(await port.readWorkFile("..hidden")).toBe("dots");
  });
  it("リポジトリの場所が、シンボリックリンクでも読める", async () => {
    expect(await createWorkTreePort(join(dir, "repo-link")).readWorkFile("coverage.xml")).toBe(
      "<coverage/>",
    );
  });
  it("ないファイル、フォルダー、読めないものは null", async () => {
    const port = createWorkTreePort(repo);
    expect(await port.readWorkFile("nothing.xml")).toBeNull();
    expect(await port.readWorkFile("folder.xml")).toBeNull();
    expect(await port.readWorkFile("coverage")).toBeNull();
    expect(await createWorkTreePort(join(dir, "no-repo")).readWorkFile("coverage.xml")).toBeNull();
  });
  it("大きさの上限を超えるファイルは null。上限ちょうどは読む", async () => {
    const port = createWorkTreePort(repo);
    expect(await port.readWorkFile("big.txt")).toBeNull();
    expect((await port.readWorkFile("exact.txt"))?.length).toBe(MAX_REPORT_CHARS);
  });
  it("リポジトリの外を指すシンボリックリンクは、読まない。中を指すものは読む", async () => {
    const port = createWorkTreePort(repo);
    expect(await port.readWorkFile("link-out.txt")).toBeNull();
    expect(await port.readWorkFile("link-dir/outside.txt")).toBeNull();
    expect(await port.readWorkFile("link-in.xml")).toBe("<coverage/>");
  });
  it("絶対パス、`..`、空、NUL を含むパスは、読まない", async () => {
    const port = createWorkTreePort(repo);
    expect(await port.readWorkFile(join(dir, "outside.txt"))).toBeNull();
    expect(await port.readWorkFile("../outside.txt")).toBeNull();
    expect(await port.readWorkFile("coverage/../coverage.xml")).toBeNull();
    expect(await port.readWorkFile("")).toBeNull();
    expect(await port.readWorkFile("coverage.xml\0x")).toBeNull();
  });
});
