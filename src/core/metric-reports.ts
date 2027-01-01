// 既存のレポートの文字から、ファイルごとの数字を読み取る。ここには、ファイルの読み書きも、外部コマンドもない(constitution I)。
// 読み取りは、どれも、形が違う、壊れている、1 つも読めないときに null を返す(読めないレポートは、ないのと同じに扱う)。

/** レポートの中のパス(レポートに書かれたまま)と、数字。 */
export type ReportValues = ReadonlyMap<string, number>;
export type ReportParser = (text: string) => ReportValues | null;

const round1 = (value: number): number => Math.round(value * 10) / 10;
const percent = (covered: number, total: number): number => round1((covered / total) * 100);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/** XML の文字参照(`&amp;`、`&#38;` など)を戻す。知らないものは、そのまま。 */
function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith("#")) {
      const code =
        name[1]?.toLowerCase() === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return Number.isSafeInteger(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    }
    return ENTITIES[name] ?? whole;
  });
}

function attributesOf(source: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of source.matchAll(/([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    out.set(m[1] ?? "", decodeEntities(m[2] ?? m[3] ?? ""));
  }
  return out;
}

interface CoberturaFile {
  readonly lines: Map<number, boolean>;
  rate: number | null;
}

/** Cobertura 形式の XML。`line` の `hits` から、実行された行の割合を出す。`line` がないときは、`line-rate`。 */
export const parseCobertura: ReportParser = (text) => {
  if (!text.includes("<coverage")) return null;
  const files = new Map<string, CoberturaFile>();
  let current: CoberturaFile | null = null;
  for (const m of text.matchAll(/<(class|line)\b([^>]*)>/g)) {
    const attrs = attributesOf(m[2] ?? "");
    if (m[1] === "class") {
      const filename = attrs.get("filename");
      if (filename === undefined || filename === "") {
        current = null;
        continue;
      }
      let file = files.get(filename);
      if (file === undefined) {
        file = { lines: new Map(), rate: null };
        files.set(filename, file);
      }
      const rate = Number(attrs.get("line-rate"));
      if (file.rate === null && attrs.has("line-rate") && Number.isFinite(rate)) file.rate = rate;
      current = file;
    } else if (current !== null) {
      const number = Number(attrs.get("number"));
      const hits = Number(attrs.get("hits"));
      if (Number.isInteger(number) && Number.isFinite(hits)) {
        current.lines.set(number, (current.lines.get(number) ?? false) || hits > 0);
      }
    }
  }
  const out = new Map<string, number>();
  for (const [filename, file] of files) {
    if (file.lines.size > 0) {
      const covered = [...file.lines.values()].filter(Boolean).length;
      out.set(filename, percent(covered, file.lines.size));
    } else if (file.rate !== null && file.rate >= 0 && file.rate <= 1) {
      out.set(filename, round1(file.rate * 100));
    }
  }
  return out.size === 0 ? null : out;
};

interface LcovRecord {
  found: number;
  hit: number;
  daFound: number;
  daHit: number;
}

/** lcov 形式。`SF` ごとに、`LH` / `LF`(なければ `DA` を数える)。 */
export const parseLcov: ReportParser = (text) => {
  const records = new Map<string, LcovRecord>();
  let current: LcovRecord | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("SF:")) {
      const path = line.slice(3);
      current = records.get(path) ?? { found: 0, hit: 0, daFound: 0, daHit: 0 };
      records.set(path, current);
    } else if (current !== null) {
      if (line.startsWith("LF:")) current.found += Number(line.slice(3)) || 0;
      else if (line.startsWith("LH:")) current.hit += Number(line.slice(3)) || 0;
      else if (line.startsWith("DA:")) {
        current.daFound += 1;
        if (Number(line.slice(3).split(",")[1]) > 0) current.daHit += 1;
      } else if (line === "end_of_record") current = null;
    }
  }
  const out = new Map<string, number>();
  for (const [path, r] of records) {
    const [found, hit] = r.found > 0 ? [r.found, r.hit] : [r.daFound, r.daHit];
    if (found > 0 && hit <= found) out.set(path, percent(hit, found));
  }
  return out.size === 0 ? null : out;
};

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const maxOf = (values: readonly number[]): number | null =>
  values.length === 0 ? null : Math.max(...values);

/** radon のブロック 1 つの、関数とメソッドの複雑度。クラス自体の値は使わず、中のメソッドを見る。 */
function radonValues(block: unknown): number[] {
  if (!isRecord(block)) return [];
  if (block["type"] === "class") {
    const methods = block["methods"];
    return Array.isArray(methods) ? (methods as unknown[]).flatMap(radonValues) : [];
  }
  const complexity = block["complexity"];
  return typeof complexity === "number" && Number.isFinite(complexity) ? [complexity] : [];
}

/** `radon cc -j` の JSON。ファイルごとに、関数とメソッドの最大。 */
export const parseRadon: ReportParser = (text) => {
  const json = parseJson(text);
  if (!isRecord(json)) return null;
  const out = new Map<string, number>();
  for (const [path, blocks] of Object.entries(json)) {
    if (!Array.isArray(blocks)) continue;
    const max = maxOf((blocks as unknown[]).flatMap(radonValues));
    if (max !== null) out.set(path, max);
  }
  return out.size === 0 ? null : out;
};

/** ESLint の JSON(`-f json`)。`complexity` の規則のメッセージの `complexity of N` の最大。 */
export const parseEslint: ReportParser = (text) => {
  const json = parseJson(text);
  if (!Array.isArray(json)) return null;
  const out = new Map<string, number>();
  for (const result of json as unknown[]) {
    if (!isRecord(result)) continue;
    const path = result["filePath"];
    const messages = result["messages"];
    if (typeof path !== "string" || !Array.isArray(messages)) continue;
    const values = (messages as unknown[]).flatMap((message) => {
      if (!isRecord(message) || message["ruleId"] !== "complexity") return [];
      const found = /complexity of (\d+)/.exec(String(message["message"]));
      return found?.[1] === undefined ? [] : [Number(found[1])];
    });
    const max = maxOf(values);
    if (max !== null) out.set(path, Math.max(max, out.get(path) ?? 0));
  }
  return out.size === 0 ? null : out;
};

/** jscpd の JSON。`statistics.formats.<言語>.sources.<ファイル>.percentage` を、小数第 1 位で読む(0〜100 の範囲だけ)。 */
export const parseJscpd: ReportParser = (text) => {
  const json = parseJson(text);
  if (!isRecord(json)) return null;
  const statistics = json["statistics"];
  const formats = isRecord(statistics) ? statistics["formats"] : null;
  if (!isRecord(formats)) return null;
  const out = new Map<string, number>();
  for (const format of Object.values(formats)) {
    const sources = isRecord(format) ? format["sources"] : null;
    if (!isRecord(sources)) continue;
    for (const [path, stat] of Object.entries(sources)) {
      const percentage = isRecord(stat) ? stat["percentage"] : null;
      if (typeof percentage === "number" && percentage >= 0 && percentage <= 100) {
        out.set(path, round1(percentage));
      }
    }
  }
  return out.size === 0 ? null : out;
};

/**
 * `ruff check --output-format json` の JSON。`filename` ごとの、指摘の数。
 * 空の配列は、指摘が 0 件のレポート(空の表)。配列でない、読める要素が 1 つもないときは null。
 */
export const parseRuffLint: ReportParser = (text) => {
  const json = parseJson(text);
  if (!Array.isArray(json)) return null;
  const out = new Map<string, number>();
  for (const item of json as unknown[]) {
    const filename = isRecord(item) ? item["filename"] : null;
    if (typeof filename === "string" && filename !== "") {
      out.set(filename, (out.get(filename) ?? 0) + 1);
    }
  }
  return json.length > 0 && out.size === 0 ? null : out;
};

/**
 * ESLint の JSON(`-f json`)の、リントの数。`messages` の数を、ファイルごとに数える。
 * `complexity` の規則のメッセージは、複雑度の指標のものなので、数えない。空の配列は、空の表。
 */
export const parseEslintLint: ReportParser = (text) => {
  const json = parseJson(text);
  if (!Array.isArray(json)) return null;
  const out = new Map<string, number>();
  for (const result of json as unknown[]) {
    if (!isRecord(result)) continue;
    const path = result["filePath"];
    const messages = result["messages"];
    if (typeof path !== "string" || path === "" || !Array.isArray(messages)) continue;
    const count = (messages as unknown[]).filter(
      (message) => !(isRecord(message) && message["ruleId"] === "complexity"),
    ).length;
    out.set(path, (out.get(path) ?? 0) + count);
  }
  return json.length > 0 && out.size === 0 ? null : out;
};

/** CSV の 1 行を、項目に分ける(`"` で囲んだ項目と、`""` に対応する)。 */
export function splitCsvLine(line: string): string[] {
  const fields: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i] ?? "";
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      fields.push(field);
      field = "";
    } else field += ch;
  }
  fields.push(field);
  return fields;
}

/** `lizard --csv` の出力。1 行が 1 つの関数。2 番目の列(CCN)と 7 番目の列(ファイル)を使い、ファイルごとの最大。 */
export const parseLizard: ReportParser = (text) => {
  const out = new Map<string, number>();
  for (const line of text.split(/\r?\n/)) {
    if (line === "") continue;
    const fields = splitCsvLine(line);
    const path = fields[6];
    const ccn = fields[1] === undefined || fields[1].trim() === "" ? Number.NaN : Number(fields[1]);
    if (fields.length < 8 || path === undefined || path === "" || !Number.isInteger(ccn)) continue;
    out.set(path, Math.max(ccn, out.get(path) ?? 0));
  }
  return out.size === 0 ? null : out;
};

/** 形を見分けずに、渡された読み取りを順に試して、最初に読めたものを返す。 */
export function parseReport(text: string, parsers: readonly ReportParser[]): ReportValues | null {
  for (const parse of parsers) {
    const values = parse(text);
    if (values !== null) return values;
  }
  return null;
}

const normalize = (path: string): string => path.replaceAll("\\", "/").replace(/^(\.\/)+/, "");

/**
 * レポートのパスを、変更したファイルのパスに結びつける。
 * 完全に一致するものを先に。それ以外は、`/` で区切った末尾が一致するもののうち、最も長いもの。
 * 1 つのレポートのパスが、複数のファイルの末尾に当たるとき(`a.py` が `x/a.py` と `y/a.py` に当たる)は、結びつけない。
 */
export function bindReport(values: ReportValues, paths: readonly string[]): Map<string, number> {
  const best = new Map<string, { length: number; value: number }>();
  for (const [reportPath, value] of values) {
    const key = normalize(reportPath);
    const exact = paths.find((p) => p === key);
    const matches =
      exact === undefined
        ? paths.filter((p) => p.endsWith(`/${key}`) || key.endsWith(`/${p}`))
        : [exact];
    const only = matches.length === 1 ? matches[0] : undefined;
    if (only === undefined) continue;
    const length = only === key ? Number.POSITIVE_INFINITY : Math.min(key.length, only.length);
    const known = best.get(only);
    if (known === undefined || length > known.length) best.set(only, { length, value });
  }
  return new Map([...best].map(([path, { value }]) => [path, value]));
}
