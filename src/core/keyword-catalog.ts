// 注意キーワードの一覧(データだけ)。並びが危険度の順で、順位は並びで決まる(docs/機能-注意キーワード.md)。
// 当たる書き方の一覧は docs/API.md の「注意キーワードの一覧」と同じにする。
// 探すときは、大文字と小文字を区別しない(正規表現には、下で `i` を付ける)。
// 検査(check:read-only)は、正規表現のリテラルと、記号を含む名前には当たらない。名前は、git の書き込み系の語と、完全に同じにしない。
// 正規表現は、入れ子の繰り返しを使わない。行をまたぐ書き方は、上限つき(`[^\n]{0,200}`)にする(ファイルは 1 MB まで読む)。
import type { Language } from "./metrics";

/** 危険度の順。 */
export const CATEGORIES = [
  "dynamic-exec",
  "os-command",
  "deserialization",
  "sql",
  "secret",
  "crypto",
  "network",
  "file",
  "db",
  "concurrency",
  "exception",
  "cache",
] as const;
export type CategoryId = (typeof CATEGORIES)[number];

export interface KeywordDefinition {
  /** キーワードの名前。一覧の中で重ならない。 */
  readonly id: string;
  readonly category: CategoryId;
  /** 言語ごとの、当たる書き方(`g` フラグ付き)。ない言語では、探さない。 */
  readonly patterns: Readonly<Partial<Record<Language, RegExp>>>;
}

/** 分類の順、分類の中は危険度の順。 */
const DEFINITIONS: readonly KeywordDefinition[] = [
  // 動的な実行
  {
    id: "eval",
    category: "dynamic-exec",
    patterns: { python: /\beval\s*\(/g, typescript: /\beval\s*\(/g },
  },
  { id: "exec", category: "dynamic-exec", patterns: { python: /(?<![.\w])exec\s*\(/g } },
  {
    id: "new Function",
    category: "dynamic-exec",
    patterns: { typescript: /\bnew\s+Function\s*\(/g },
  },
  { id: "vm.run", category: "dynamic-exec", patterns: { typescript: /\bvm\.run\w*\(/g } },
  { id: "__import__", category: "dynamic-exec", patterns: { python: /\b__import__\s*\(/g } },
  // OSコマンド
  { id: "subprocess", category: "os-command", patterns: { python: /\bsubprocess\b/g } },
  {
    id: "os.system",
    category: "os-command",
    patterns: { python: /\bos\.(?:system|popen)\s*\(/g },
  },
  { id: "child_process", category: "os-command", patterns: { typescript: /\bchild_process\b/g } },
  {
    id: "execSync",
    category: "os-command",
    patterns: { typescript: /\b(?:execSync|spawnSync|execFileSync)\s*\(/g },
  },
  // 逆シリアライズ
  { id: "pickle", category: "deserialization", patterns: { python: /\bpickle\b/g } },
  {
    id: "marshal",
    category: "deserialization",
    patterns: { python: /\bmarshal\.loads?\s*\(/g },
  },
  { id: "yaml.load", category: "deserialization", patterns: { python: /\byaml\.load\s*\(/g } },
  {
    id: "deserialize",
    category: "deserialization",
    patterns: { typescript: /\bdeserialize\s*\(/g },
  },
  // クエリ(SQL)。大文字だけ(小文字は、文章の中にも多い)
  {
    id: "SELECT",
    category: "sql",
    patterns: {
      python: /\bSELECT\b[^\n]{0,200}\bFROM\b/g,
      typescript: /\bSELECT\b[^\n]{0,200}\bFROM\b/g,
    },
  },
  {
    id: "INSERT",
    category: "sql",
    patterns: { python: /\bINSERT\s+INTO\b/g, typescript: /\bINSERT\s+INTO\b/g },
  },
  {
    id: "UPDATE",
    category: "sql",
    patterns: {
      python: /\bUPDATE\b[^\n]{0,200}\bSET\b/g,
      typescript: /\bUPDATE\b[^\n]{0,200}\bSET\b/g,
    },
  },
  {
    id: "DELETE",
    category: "sql",
    patterns: { python: /\bDELETE\s+FROM\b/g, typescript: /\bDELETE\s+FROM\b/g },
  },
  {
    id: "execute",
    category: "sql",
    patterns: {
      python: /\.(?:execute|executemany|executescript)\s*\(/g,
      typescript: /\$(?:query|execute)RawUnsafe\b/g,
    },
  },
  // 秘密情報らしき文字列。当たった文字は、外に出さない(数と名前だけ)
  {
    id: "PRIVATE KEY",
    category: "secret",
    patterns: {
      python: /-----BEGIN [A-Z ]{0,20}PRIVATE KEY-----/g,
      typescript: /-----BEGIN [A-Z ]{0,20}PRIVATE KEY-----/g,
    },
  },
  {
    id: "AKIA…",
    category: "secret",
    patterns: { python: /\bAKIA[0-9A-Z]{16}\b/g, typescript: /\bAKIA[0-9A-Z]{16}\b/g },
  },
  {
    id: "password =",
    category: "secret",
    patterns: {
      python: /(?:password|passwd|pwd)\w{0,30}\s{0,20}[:=]\s{0,20}["'][^"'\n]{1,200}["']/gi,
      typescript: /(?:password|passwd|pwd)\w{0,30}\s{0,20}[:=]\s{0,20}["'][^"'\n]{1,200}["']/gi,
    },
  },
  {
    id: "secret =",
    category: "secret",
    patterns: {
      python: /(?:api[_-]?key|secret|token)\w{0,30}\s{0,20}[:=]\s{0,20}["'][^"'\n]{8,200}["']/gi,
      typescript:
        /(?:api[_-]?key|secret|token)\w{0,30}\s{0,20}[:=]\s{0,20}["'][^"'\n]{8,200}["']/gi,
    },
  },
  // 暗号・乱数
  {
    id: "TLS検証の無効化",
    category: "crypto",
    patterns: {
      python: /\bverify\s*=\s*False\b/g,
      typescript: /\brejectUnauthorized\s*:\s*false\b/g,
    },
  },
  {
    id: "md5",
    category: "crypto",
    patterns: { python: /\bmd5\b/gi, typescript: /\bmd5\b/gi },
  },
  {
    id: "sha1",
    category: "crypto",
    patterns: { python: /\bsha-?1\b/gi, typescript: /\bsha-?1\b/gi },
  },
  {
    id: "ECB/DES/RC4",
    category: "crypto",
    patterns: {
      python: /(?<![A-Za-z0-9])(?:ECB|DES|RC4)(?![A-Za-z0-9])/g,
      typescript: /(?<![A-Za-z0-9])(?:ECB|DES|RC4)(?![A-Za-z0-9])/g,
    },
  },
  {
    id: "random",
    category: "crypto",
    patterns: {
      python: /\brandom\.(?:random|randint|choice|choices|randrange|shuffle|sample)\s*\(/g,
      typescript: /\bMath\.random\s*\(/g,
    },
  },
  // 外部への通信
  {
    id: "requests",
    category: "network",
    patterns: { python: /\brequests\.(?:get|post|put|patch|head|request|delete)\s*\(/g },
  },
  { id: "urllib", category: "network", patterns: { python: /\burllib\b/g } },
  { id: "socket", category: "network", patterns: { python: /\bsocket\b/g } },
  { id: "fetch(", category: "network", patterns: { typescript: /(?<![.\w])fetch\s*\(/g } },
  { id: "axios", category: "network", patterns: { typescript: /\baxios\b/g } },
  { id: "WebSocket", category: "network", patterns: { typescript: /\bWebSocket\b/g } },
  // ファイルアクセス
  { id: "open(", category: "file", patterns: { python: /(?<![.\w])open\s*\(/g } },
  { id: "shutil", category: "file", patterns: { python: /\bshutil\b/g } },
  {
    id: "os.remove",
    category: "file",
    patterns: { python: /\bos\.(?:remove|unlink|rmdir|rename|makedirs)\b/g },
  },
  { id: "readFile", category: "file", patterns: { typescript: /\breadFile(?:Sync)?\b/g } },
  {
    id: "writeFile",
    category: "file",
    patterns: { typescript: /\b(?:writeFile|appendFile)(?:Sync)?\b|\bcreateWriteStream\b/g },
  },
  {
    id: "unlink",
    category: "file",
    patterns: { typescript: /\b(?:unlink|unlinkSync|rmdir|rmdirSync|rmSync)\b/g },
  },
  // DB接続
  {
    id: "connect(",
    category: "db",
    patterns: { python: /\.connect\s*\(/g, typescript: /\.connect\s*\(/g },
  },
  { id: "sqlite3", category: "db", patterns: { python: /\bsqlite3\b/g } },
  { id: "psycopg", category: "db", patterns: { python: /\bpsycopg2?\b/g } },
  { id: "create_engine", category: "db", patterns: { python: /\bcreate_engine\s*\(/g } },
  {
    id: "createPool",
    category: "db",
    patterns: { typescript: /\b(?:createPool|createConnection)\b/g },
  },
  { id: "PrismaClient", category: "db", patterns: { typescript: /\bPrismaClient\b/g } },
  // 並行処理
  { id: "threading", category: "concurrency", patterns: { python: /\bthreading\b/g } },
  {
    id: "multiprocessing",
    category: "concurrency",
    patterns: { python: /\bmultiprocessing\b/g },
  },
  { id: "asyncio", category: "concurrency", patterns: { python: /\basyncio\b/g } },
  {
    id: "worker_threads",
    category: "concurrency",
    patterns: { typescript: /\bworker_threads\b|\bnew\s+Worker\s*\(/g },
  },
  {
    id: "Promise.all",
    category: "concurrency",
    patterns: { typescript: /\bPromise\.all\s*\(/g },
  },
  {
    id: "setInterval",
    category: "concurrency",
    patterns: { typescript: /\bsetInterval\s*\(/g },
  },
  // 例外処理
  {
    id: "except: pass",
    category: "exception",
    patterns: { python: /\bexcept\b[^\n:]{0,100}:[ \t]*(?:\n[ \t]*)?pass\b/g },
  },
  {
    id: "catch {}",
    category: "exception",
    patterns: { typescript: /\bcatch\s*(?:\([^)\n]{0,100}\))?\s*\{\s*\}/g },
  },
  { id: "except:", category: "exception", patterns: { python: /\bexcept\s*:/g } },
  {
    id: "except Exception",
    category: "exception",
    patterns: { python: /\bexcept\s+(?:Exception|BaseException)\b/g },
  },
  { id: "catch", category: "exception", patterns: { typescript: /\bcatch\b/g } },
  // キャッシュ
  {
    id: "lru_cache",
    category: "cache",
    patterns: { python: /\blru_cache\b|\bfunctools\.cache\b/g },
  },
  {
    id: "redis",
    category: "cache",
    patterns: { python: /\bredis\b/gi, typescript: /\bredis\b/gi },
  },
  {
    id: "memoize",
    category: "cache",
    patterns: { python: /\bmemoize\b/gi, typescript: /\bmemoize\b/gi },
  },
];

const ignoreCase = (re: RegExp): RegExp =>
  re.flags.includes("i") ? re : new RegExp(re.source, `${re.flags}i`);

/** 標準のキーワードの一覧。当たり方は、大文字と小文字を区別しない。 */
export const ENTRIES: readonly KeywordDefinition[] = DEFINITIONS.map((e) => ({
  ...e,
  patterns: Object.fromEntries(
    Object.entries(e.patterns).map(([language, re]) => [language, ignoreCase(re)]),
  ),
}));

/** キーワードの名前から、危険度の順位(0 が最も危険)。 */
export const KEYWORD_RANK: ReadonlyMap<string, number> = new Map(ENTRIES.map((e, i) => [e.id, i]));
