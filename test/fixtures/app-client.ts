/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment -- テストで、JSON の応答を、ゆるく読むため */
// App のバックエンドへ、ゲートウェイと同じ署名を付けて送る、テスト用の口。
import { randomBytes } from "node:crypto";
import { signProxyRequest } from "../../src/app/proxy-auth";

export const TEST_SECRET = "test-proxy-secret";

export async function signedFetch(
  origin: string,
  method: "GET" | "POST",
  target: string,
  body?: unknown,
  secret = TEST_SECRET,
): Promise<{ status: number; json: any }> {
  const raw = body === undefined ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
  const nonce = randomBytes(16).toString("hex");
  const ts = Math.floor(Date.now() / 1000);
  const res = await fetch(`${origin}${target}`, {
    method,
    headers: {
      "x-kirocrew-proxy-v2": signProxyRequest(secret, method, target, raw, ts, nonce),
      "x-kirocrew-proxy-nonce": nonce,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: raw }),
  });
  const json: any = await res.json();
  return { status: res.status, json };
}
