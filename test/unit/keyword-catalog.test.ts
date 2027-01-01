import { describe, expect, it } from "vitest";
import { CATEGORIES, ENTRIES, KEYWORD_RANK } from "../../src/core/keyword-catalog";
import { countKeywords } from "../../src/core/keywords";
import type { Language } from "../../src/core/metrics";

/** キーワードごとの、当たる例と、当たらない例(言語つき)。一覧の全項目が、ここに 1 つ以上ある。 */
// 秘密情報の検査(gitleaks)に当たらないよう、文字を分けて組み立てる
const AWS_ID = ["AKIA", "ABCDEFGHIJKLMNOP"].join("");
const LONG_VALUE = ["abcdefgh", "12345"].join("");

type Case = [id: string, language: Language, hit: string, miss: string];
const CASES: Case[] = [
  ["eval", "python", "x = eval(s)", "evaluate(s)"],
  ["eval", "typescript", "const x = eval (s);", "const evaluated = 1;"],
  ["exec", "python", "exec(code)", "regex.exec(code)"],
  ["new Function", "typescript", "new Function('a', 'return a')", "Function.prototype"],
  ["vm.run", "typescript", "vm.runInNewContext(code)", "vm.create()"],
  ["__import__", "python", "m = __import__('os')", "import os"],
  ["subprocess", "python", "import subprocess", "sub_process = 1"],
  ["os.system", "python", "os.system('ls')", "os.path.join(a, b)"],
  ["os.system", "python", "os.popen('ls')", "os.environ"],
  ["child_process", "typescript", 'import x from "node:child_process";', "childProcess"],
  ["execSync", "typescript", "execSync('ls')", "execSyncer"],
  ["execSync", "typescript", "spawnSync ('ls')", "spawnSyncs"],
  ["pickle", "python", "pickle.loads(b)", "pickled_cucumber"],
  ["marshal", "python", "marshal.loads(b)", "marshal.dumps(b)"],
  ["yaml.load", "python", "yaml.load(s)", "yaml.safe_load(s)"],
  ["deserialize", "typescript", "deserialize(s)", "deserializer"],
  ["SELECT", "python", 'q = "SELECT a FROM t WHERE x"', "SELECT a"],
  ["SELECT", "python", "select a from t", "from t select"],
  ["SELECT", "typescript", "Select a From t", "select"],
  ["eval", "python", "EVAL(x)", "evaluate(x)"],
  ["exec", "python", "Exec(code)", "Exec"],
  ["random", "typescript", "math.RANDOM()", "math.floor(1)"],
  ["ECB/DES/RC4", "python", "aes.mode_ecb", "decode"],
  ["subprocess", "python", "import SubProcess", "sub_process"],
  ["open(", "python", "OPEN(p)", "Opened(p)"],
  ["INSERT", "typescript", "INSERT INTO t VALUES (1)", "INSERT t"],
  ["UPDATE", "python", "UPDATE t SET a = 1", "UPDATE\nSET"],
  ["DELETE", "typescript", "DELETE FROM t", "DELETE t"],
  ["execute", "python", "cur.execute(q)", "execute_later"],
  ["execute", "python", "cur.executemany(q, rows)", "executor(q)"],
  ["execute", "typescript", "db.$queryRawUnsafe(q)", "db.$queryRaw(q)"],
  ["PRIVATE KEY", "python", "-----BEGIN RSA PRIVATE KEY-----", "-----BEGIN PUBLIC KEY-----"],
  ["AKIA…", "typescript", `const k = '${AWS_ID}';`, "AKIAshort"],
  ["password =", "python", 'password = "hunter2"', 'password = ""'],
  ["password =", "typescript", "const o = { PASSWORD: 'x1' };", "password: string;"],
  ["secret =", "python", `api_key = "${LONG_VALUE}"`, 'api_key = "short"'],
  ["secret =", "typescript", `access_token: '${LONG_VALUE}'`, "token = getToken()"],
  ["TLS検証の無効化", "python", "requests.get(u, verify=False)", "verify=True"],
  ["TLS検証の無効化", "typescript", "{ rejectUnauthorized: false }", "rejectUnauthorized: true"],
  ["md5", "python", "hashlib.md5(b)", "md5sum"],
  ["sha1", "typescript", 'createHash("sha1")', "sha256"],
  ["sha1", "python", "SHA-1", "sha12"],
  ["ECB/DES/RC4", "python", "AES.MODE_ECB", "DESCRIBE"],
  ["random", "python", "random.randint(1, 9)", "secrets.randbelow(9)"],
  ["random", "typescript", "Math.random()", "crypto.randomUUID()"],
  ["requests", "python", "requests.post(u)", "myrequests.post(u)"],
  ["urllib", "python", "import urllib.request", "urllibs"],
  ["socket", "python", "s = socket.socket()", "sockets"],
  ["fetch(", "typescript", "await fetch (url)", "prefetch(url)"],
  ["axios", "typescript", "axios.get(u)", "axioms"],
  ["WebSocket", "typescript", "new WebSocket(u)", "WebSockets"],
  ["open(", "python", "with open(p) as f:", "reopen(p)"],
  ["shutil", "python", "shutil.rmtree(p)", "shutils"],
  ["os.remove", "python", "os.remove(p)", "os.path.exists(p)"],
  ["readFile", "typescript", "readFileSync(p)", "readFileAsync(p)"],
  ["writeFile", "typescript", "await writeFile(p, s)", "writeFileToDisk(p)"],
  ["writeFile", "typescript", "createWriteStream(p)", "createReadStream(p)"],
  ["unlink", "typescript", "await unlink(p)", "unlinked"],
  ["connect(", "python", "conn = db.connect(dsn)", "reconnect(dsn)"],
  ["sqlite3", "python", "import sqlite3", "sqlite33"],
  ["psycopg", "python", "import psycopg2", "psycopg3x"],
  ["create_engine", "python", "create_engine(url)", "create_engines(url)"],
  ["createPool", "typescript", "mysql.createPool(o)", "createPools"],
  ["PrismaClient", "typescript", "new PrismaClient()", "Prisma"],
  ["threading", "python", "import threading", "threadings"],
  ["multiprocessing", "python", "import multiprocessing", "multiprocessings"],
  ["asyncio", "python", "asyncio.run(main())", "asyncios"],
  ["worker_threads", "typescript", "from 'node:worker_threads'", "worker_thread"],
  ["worker_threads", "typescript", "new Worker (p)", "new Workers(p)"],
  ["Promise.all", "typescript", "await Promise.all(xs)", "Promise.allSettled(xs)"],
  ["setInterval", "typescript", "setInterval(f, 1)", "setIntervals(f)"],
  ["except: pass", "python", "except ValueError:\n    pass", "except ValueError:\n    return"],
  ["except: pass", "python", "except: pass", "except: print()"],
  ["catch {}", "typescript", "try { a(); } catch (e) { }", "catch (e) { log(e); }"],
  ["catch {}", "typescript", "catch {}", "catch { a(); }"],
  ["except:", "python", "except:", "except ValueError:"],
  ["except Exception", "python", "except Exception as e:", "except ExceptionGroup:"],
  ["catch", "typescript", "p.catch(f)", "catching"],
  ["lru_cache", "python", "@functools.lru_cache", "lru_cached"],
  ["lru_cache", "python", "@functools.cache", "@functools.wraps"],
  ["redis", "typescript", "new Redis(u); redis.get(k)", "redisplay"],
  ["memoize", "python", "@Memoize", "memoized"],
];

describe("キーワードの一覧", () => {
  it("名前が重ならない", () => {
    const ids = ENTRIES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("一覧の並びは、分類の順(危険度の順)と同じ", () => {
    const ranks = ENTRIES.map((e) => CATEGORIES.indexOf(e.category));
    expect(ranks.every((r) => r >= 0)).toBe(true);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(new Set(ranks).size).toBe(CATEGORIES.length);
  });

  it("危険度の順位は、一覧の並び", () => {
    ENTRIES.forEach((e, i) => {
      expect(KEYWORD_RANK.get(e.id)).toBe(i);
    });
  });

  it("分類は 12 で、依頼の例が先頭に並ぶ", () => {
    expect(CATEGORIES.slice(0, 4)).toEqual([
      "dynamic-exec",
      "os-command",
      "deserialization",
      "sql",
    ]);
    expect(CATEGORIES).toHaveLength(12);
  });

  it("正規表現は、大文字・小文字を区別しない(i)、g フラグ付きで、空の文字に当たらない", () => {
    for (const e of ENTRIES) {
      for (const re of Object.values(e.patterns)) {
        expect(re.flags).toContain("g");
        expect(re.flags).toContain("i");
        expect("".match(re)).toBeNull();
      }
    }
  });

  it("どのキーワードにも、当たる例と、当たらない例がある", () => {
    const covered = new Set(CASES.map(([id]) => id));
    for (const e of ENTRIES) expect(covered.has(e.id)).toBe(true);
  });

  it.each(CASES)("%s(%s): %j は当たり、%j は当たらない", (id, language, hit, miss) => {
    expect(countKeywords(language, hit).get(id) ?? 0).toBeGreaterThan(0);
    expect(countKeywords(language, miss).get(id) ?? 0).toBe(0);
  });

  it("言語にないキーワードは、その言語では数えない", () => {
    expect(countKeywords("typescript", "exec(x)").size).toBe(0);
    expect(countKeywords("python", "new Function('a')").get("new Function")).toBeUndefined();
  });
});
