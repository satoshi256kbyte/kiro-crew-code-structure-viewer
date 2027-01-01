import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { startServer } from "../../src/server/main";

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
});
