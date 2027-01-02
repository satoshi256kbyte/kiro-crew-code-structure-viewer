// Kiro Crew のゲートウェイが、App のバックエンドへ転送した要求の署名(v2)を確かめる。
// App Kit の api-reference.md「Replay-proof v2 signature」の参照実装に沿う(依存なし)。
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const MAX_SKEW_SECONDS = 60;
const NONCE_RE = /^[0-9a-f]{32}$/;
const TIMESTAMP_RE = /^[0-9]{1,12}$/;

export interface ProxyRequest {
  readonly method: string;
  /** 要求の行の、生の target(`/api/x?y=1`)。 */
  readonly target: string;
  readonly body: Buffer;
  readonly signature: string | undefined;
  readonly nonce: string | undefined;
  /** 今の時刻(秒)。テストのときだけ渡す。 */
  readonly now?: number;
}

/** 1 つのバックエンドに 1 つ作る(使った nonce を、60 秒覚える)。秘密がなければ、すべて断る。 */
export function createProxyVerifier(
  secret: string,
  maxEntries = 4096,
): (request: ProxyRequest) => boolean {
  const seen = new Map<string, number>();
  return ({ method, target, body, signature, nonce, now = Date.now() / 1000 }) => {
    if (secret === "" || typeof signature !== "string" || typeof nonce !== "string") return false;
    if (!NONCE_RE.test(nonce)) return false;
    const sep = signature.indexOf(":");
    if (sep < 0) return false;
    const ts = signature.slice(0, sep);
    if (!TIMESTAMP_RE.test(ts) || Math.abs(now - Number(ts)) > MAX_SKEW_SECONDS) return false;
    const given = Buffer.from(signature.slice(sep + 1), "utf8");
    const bodyHash = createHash("sha256").update(body).digest("hex");
    const expected = Buffer.from(
      createHmac("sha256", secret)
        .update(`v2:${ts}:${nonce}:${method}:${target}:${bodyHash}`)
        .digest("hex"),
      "utf8",
    );
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
    for (const [key, expiry] of seen) if (expiry < now) seen.delete(key);
    if (seen.has(nonce) || seen.size >= maxEntries) return false;
    seen.set(nonce, Number(ts) + MAX_SKEW_SECONDS);
    return true;
  };
}

/** テストと煙の確かめのために、ゲートウェイと同じ形の署名を作る。 */
export function signProxyRequest(
  secret: string,
  method: string,
  target: string,
  body: Buffer,
  ts: number,
  nonce: string,
): string {
  const bodyHash = createHash("sha256").update(body).digest("hex");
  const mac = createHmac("sha256", secret)
    .update(`v2:${String(ts)}:${nonce}:${method}:${target}:${bodyHash}`)
    .digest("hex");
  return `${String(ts)}:${mac}`;
}
