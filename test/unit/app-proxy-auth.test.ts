import { describe, expect, it } from "vitest";
import { createProxyVerifier, signProxyRequest } from "../../src/app/proxy-auth";

const SECRET = "s3cret";
const NONCE = "0123456789abcdef0123456789abcdef";
const body = Buffer.from('{"a":1}');

const request = (overrides: Record<string, unknown> = {}) => {
  const now = 1_800_000_000;
  return {
    method: "POST",
    target: "/api/keywords?repo=%2Fa&ref=x",
    body,
    signature: signProxyRequest(SECRET, "POST", "/api/keywords?repo=%2Fa&ref=x", body, now, NONCE),
    nonce: NONCE,
    now,
    ...overrides,
  };
};

describe("createProxyVerifier", () => {
  it("ゲートウェイの署名(v2)を受ける。同じ nonce の 2 度目は断る", () => {
    const verify = createProxyVerifier(SECRET);
    expect(verify(request())).toBe(true);
    expect(verify(request())).toBe(false);
  });
  it("秘密がない、署名や nonce がない、形が違うものは、断る", () => {
    expect(createProxyVerifier("")(request())).toBe(false);
    const verify = createProxyVerifier(SECRET);
    expect(verify(request({ signature: undefined }))).toBe(false);
    expect(verify(request({ nonce: undefined }))).toBe(false);
    expect(verify(request({ nonce: "XYZ" }))).toBe(false);
    expect(verify(request({ signature: "nocolon" }))).toBe(false);
    expect(verify(request({ signature: "abc:def" }))).toBe(false);
    expect(verify(request({ signature: "1800000000:short" }))).toBe(false);
  });
  it("本文、道、方法、秘密が違えば、断る", () => {
    const verify = createProxyVerifier(SECRET);
    expect(verify(request({ body: Buffer.from("{}") }))).toBe(false);
    expect(verify(request({ target: "/api/keywords?repo=%2Fb&ref=x" }))).toBe(false);
    expect(verify(request({ method: "GET" }))).toBe(false);
    expect(createProxyVerifier("other")(request())).toBe(false);
  });
  it("時刻が 60 秒より離れていれば、断る。60 秒ちょうどは受ける", () => {
    expect(createProxyVerifier(SECRET)(request({ now: 1_800_000_061 }))).toBe(false);
    expect(createProxyVerifier(SECRET)(request({ now: 1_799_999_939 }))).toBe(false);
    expect(createProxyVerifier(SECRET)(request({ now: 1_800_000_060 }))).toBe(true);
  });
  it("覚える nonce の数が上限なら、断る。期限が過ぎたものは、捨てる", () => {
    const verify = createProxyVerifier(SECRET, 1);
    expect(verify(request())).toBe(true);
    const other = "f".repeat(32);
    const now = 1_800_000_000;
    const sig = signProxyRequest(SECRET, "POST", "/api/keywords?repo=%2Fa&ref=x", body, now, other);
    expect(verify(request({ nonce: other, signature: sig }))).toBe(false);
    const later = now + 61;
    const sig2 = signProxyRequest(
      SECRET,
      "POST",
      "/api/keywords?repo=%2Fa&ref=x",
      body,
      later,
      other,
    );
    expect(verify(request({ nonce: other, signature: sig2, now: later }))).toBe(true);
  });
  it("時刻を渡さなければ、今の時刻で確かめる", () => {
    const now = Math.floor(Date.now() / 1000);
    const sig = signProxyRequest(SECRET, "GET", "/api/x", Buffer.alloc(0), now, NONCE);
    expect(
      createProxyVerifier(SECRET)({
        method: "GET",
        target: "/api/x",
        body: Buffer.alloc(0),
        signature: sig,
        nonce: NONCE,
      }),
    ).toBe(true);
  });
});
