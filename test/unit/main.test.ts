import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { startServer } from "../../src/server/main";
import { buildChangeTreeRepo } from "../fixtures/change-tree";

describe("startServer", () => {
  it("指定のアドレスで待ち受け、/healthz に答える", async () => {
    const server = startServer({ PORT: "18999", BIND_HOST: "127.0.0.1" });
    try {
      await new Promise((resolve) => server.once("listening", resolve));
      expect((server.address() as AddressInfo).port).toBe(18999);
      const res = await fetch("http://127.0.0.1:18999/healthz");
      expect(res.ok).toBe(true);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
  it("TARGET_REPO の対象を読む", async () => {
    const dir = mkdtempSync(join(tmpdir(), "rsv-main-"));
    buildChangeTreeRepo(join(dir, "sample"));
    const server = startServer({
      PORT: "18998",
      BIND_HOST: "127.0.0.1",
      TARGET_REPO: join(dir, "sample"),
    });
    try {
      await new Promise((resolve) => server.once("listening", resolve));
      const res = await fetch("http://127.0.0.1:18998/api/change-tree");
      expect(await res.json()).toMatchObject({
        repo: "sample",
        branch: "feature/tree",
        base: "main",
      });
      const diagram = await fetch("http://127.0.0.1:18998/api/class-diagram?ref=feature/classes");
      expect(await diagram.json()).toMatchObject({ branch: "feature/classes" });
    } finally {
      await new Promise((resolve) => server.close(resolve));
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
