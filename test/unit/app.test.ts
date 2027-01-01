import { describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app";

describe("createApp", () => {
  const app = createApp();
  it("/healthz は ok を返す", async () => {
    const res = await app.request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });
  it("/ は画面の枠を返す", async () => {
    const res = await app.request("/");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Kiro Crew Code Structure Viewer");
  });
  it("安全のためのヘッダーを付ける", async () => {
    const res = await app.request("/healthz");
    expect(res.headers.get("content-security-policy")).toBe("default-src 'self'");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });
  it("ないパスは 404", async () => {
    expect((await app.request("/nothing")).status).toBe(404);
  });
});
