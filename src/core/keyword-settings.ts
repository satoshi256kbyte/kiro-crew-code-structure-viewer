// 利用者が編集した、注意キーワードの一覧(標準のキーワードを外す、自分のキーワードを足す)。
// 入力の確認は、画面とサーバーで同じ関数を使う(constitution II)。自分のキーワードは、文字どおりに探す(正規表現にしない)。
// ファイルの読み書きも、画面の文字もない(docs/機能-注意キーワード.md、docs/API.md の `POST /api/keywords`)。
import { CATEGORIES, ENTRIES } from "./keyword-catalog";
import type { Language } from "./metrics";

export const LIMITS = {
  /** 足せるキーワードの数。 */
  customMax: 50,
  /** 名前の長さ(見える文字の数)。 */
  nameMax: 40,
  /** 探す文字の長さ。 */
  textMax: 100,
  /** 自分の分類の名前の長さ。 */
  categoryMax: 30,
  /** `POST` の本文の大きさ(文字数)。 */
  bodyMax: 65_536,
} as const;

/** 自分の分類の名前の前に付ける印。 */
export const CUSTOM_PREFIX = "x:";

export type CustomLanguage = "all" | Language;

export interface CustomKeyword {
  readonly keyword: string;
  /** 標準の分類の名前、または `x:<自分の分類の名前>`。 */
  readonly category: string;
  readonly language: CustomLanguage;
  /** そのままの文字として探す文字。 */
  readonly text: string;
}

export interface KeywordSettings {
  /** 数えない、標準のキーワードの名前。 */
  readonly disabled: readonly string[];
  readonly custom: readonly CustomKeyword[];
}

export const EMPTY_SETTINGS: KeywordSettings = { disabled: [], custom: [] };

export type SettingsError =
  | "bad-shape"
  | "unknown-keyword"
  | "too-many"
  | "empty-name"
  | "empty-text"
  | "too-long-name"
  | "too-long-text"
  | "bad-char"
  | "bad-category"
  | "duplicate-name"
  | "duplicate-text";

/** 数える一覧の 1 項目。`RegExp` は標準、文字列は自分のキーワード(小文字にしてある)。 */
export interface CatalogEntry {
  readonly id: string;
  readonly category: string;
  readonly matchers: Readonly<Partial<Record<Language, RegExp | string>>>;
}

/** 編集を反映した、数える一覧。並びが、初期の危険度の順。 */
export interface Catalog {
  readonly entries: readonly CatalogEntry[];
  /** キーワードの名前から、並びの位置。 */
  readonly rank: ReadonlyMap<string, number>;
  readonly categoryOf: ReadonlyMap<string, string>;
  /** 分類の初期の並び(標準、自分の分類の順)。 */
  readonly categories: readonly string[];
}

const STANDARD_IDS: ReadonlySet<string> = new Set(ENTRIES.map((e) => e.id));
const STANDARD_CATEGORIES: ReadonlySet<string> = new Set(CATEGORIES);
const LANGUAGES_OF_CUSTOM: ReadonlySet<string> = new Set(["all", "python", "typescript"]);
const ITEM_KEYS = ["category", "keyword", "language", "text"];

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** 見える文字の数(絵文字も 1 文字)。 */
const length = (s: string): number => Array.from(s).length;

/** 改行などの制御文字を含むか。 */
function hasControl(s: string): boolean {
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

const overlaps = (a: CustomLanguage, b: CustomLanguage): boolean =>
  a === "all" || b === "all" || a === b;

/**
 * 足すキーワード 1 つを、決まりに照らす。すでにあるキーワード(`existing`)との重なりも見る。合えば null。
 * 画面と、サーバーが、同じ関数を使う。
 */
export function checkCustom(
  existing: { readonly custom: readonly CustomKeyword[] },
  item: unknown,
): SettingsError | null {
  if (!isRecord(item)) return "bad-shape";
  const keys = Object.keys(item).sort();
  if (keys.length !== ITEM_KEYS.length || keys.some((k, i) => k !== ITEM_KEYS[i])) {
    return "bad-shape";
  }
  const { keyword, category, language, text } = item;
  if (
    typeof keyword !== "string" ||
    typeof category !== "string" ||
    typeof text !== "string" ||
    typeof language !== "string" ||
    !LANGUAGES_OF_CUSTOM.has(language)
  ) {
    return "bad-shape";
  }
  if (existing.custom.length >= LIMITS.customMax) return "too-many";
  if (keyword.trim() === "") return "empty-name";
  if (length(keyword) > LIMITS.nameMax) return "too-long-name";
  if (text.trim() === "") return "empty-text";
  if (length(text) > LIMITS.textMax) return "too-long-text";
  if (hasControl(keyword) || hasControl(text) || hasControl(category)) return "bad-char";
  if (!STANDARD_CATEGORIES.has(category)) {
    const name = category.startsWith(CUSTOM_PREFIX) ? category.slice(CUSTOM_PREFIX.length) : "";
    if (name.trim() === "" || length(name) > LIMITS.categoryMax) return "bad-category";
  }
  const lowerName = keyword.toLowerCase();
  if (
    [...STANDARD_IDS].some((id) => id.toLowerCase() === lowerName) ||
    existing.custom.some((c) => c.keyword.toLowerCase() === lowerName)
  ) {
    return "duplicate-name";
  }
  const lowerText = text.toLowerCase();
  if (
    existing.custom.some(
      (c) => c.text.toLowerCase() === lowerText && overlaps(c.language, language as CustomLanguage),
    )
  ) {
    return "duplicate-text";
  }
  return null;
}

export type ValidateResult =
  { ok: true; value: KeywordSettings } | { ok: false; error: SettingsError };

/** 外から来た編集(`POST` の本文)を、厳しく確かめる。1 つでも合わなければ、断る。 */
export function validateSettings(input: unknown): ValidateResult {
  if (!isRecord(input)) return { ok: false, error: "bad-shape" };
  if (Object.keys(input).some((k) => k !== "disabled" && k !== "custom")) {
    return { ok: false, error: "bad-shape" };
  }
  const rawDisabled = input["disabled"] ?? [];
  const rawCustom = input["custom"] ?? [];
  if (!Array.isArray(rawDisabled) || !Array.isArray(rawCustom)) {
    return { ok: false, error: "bad-shape" };
  }
  const disabled: string[] = [];
  for (const id of rawDisabled as unknown[]) {
    if (typeof id !== "string") return { ok: false, error: "bad-shape" };
    if (!STANDARD_IDS.has(id) || disabled.includes(id)) {
      return { ok: false, error: "unknown-keyword" };
    }
    disabled.push(id);
  }
  const custom: CustomKeyword[] = [];
  for (const item of rawCustom as unknown[]) {
    const error = checkCustom({ custom }, item);
    if (error !== null) return { ok: false, error };
    custom.push(item as CustomKeyword);
  }
  return { ok: true, value: { disabled, custom } };
}

/** ブラウザに覚えた文字から、編集を読む。決まりに合わない項目は、捨てる(壊れた値で、画面が止まらないように)。 */
export function readSettings(raw: string | null): KeywordSettings {
  if (raw === null) return EMPTY_SETTINGS;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return EMPTY_SETTINGS;
  }
  if (!isRecord(json)) return EMPTY_SETTINGS;
  const disabled: string[] = [];
  if (Array.isArray(json["disabled"])) {
    for (const id of json["disabled"] as unknown[]) {
      if (typeof id === "string" && STANDARD_IDS.has(id) && !disabled.includes(id)) {
        disabled.push(id);
      }
    }
  }
  const custom: CustomKeyword[] = [];
  if (Array.isArray(json["custom"])) {
    for (const item of json["custom"] as unknown[]) {
      if (checkCustom({ custom }, item) === null) custom.push(item as CustomKeyword);
    }
  }
  return { disabled, custom };
}

/** 覚える文字。編集がなければ null(鍵を消す)。 */
export function serializeSettings(settings: KeywordSettings): string | null {
  if (settings.disabled.length === 0 && settings.custom.length === 0) return null;
  return JSON.stringify({ disabled: settings.disabled, custom: settings.custom });
}

/** 小文字にした文字の中の、探す文字(小文字)の数。重ならずに数える。 */
export function countLowered(haystack: string, needle: string): number {
  if (needle === "") return 0;
  let count = 0;
  let at = haystack.indexOf(needle);
  while (at !== -1) {
    count += 1;
    at = haystack.indexOf(needle, at + needle.length);
  }
  return count;
}

/** 文字どおりに(正規表現でなく)、大文字・小文字を区別せずに、数える。ロケールに依らない。 */
export const countLiteral = (text: string, needle: string): number =>
  countLowered(text.toLowerCase(), needle.toLowerCase());

/** 編集を反映した、数える一覧を組み立てる。`settings` は、確かめてあるもの。 */
export function buildCatalog(settings: KeywordSettings = EMPTY_SETTINGS): Catalog {
  const disabled = new Set(settings.disabled);
  const categories: string[] = [...CATEGORIES];
  for (const c of settings.custom) {
    if (!categories.includes(c.category)) categories.push(c.category);
  }
  const entries: CatalogEntry[] = [];
  for (const category of categories) {
    for (const e of ENTRIES) {
      if (e.category === category && !disabled.has(e.id)) {
        entries.push({ id: e.id, category, matchers: e.patterns });
      }
    }
    for (const c of settings.custom) {
      if (c.category !== category) continue;
      const lowered = c.text.toLowerCase();
      entries.push({
        id: c.keyword,
        category,
        matchers:
          c.language === "all"
            ? { python: lowered, typescript: lowered }
            : { [c.language]: lowered },
      });
    }
  }
  return {
    entries,
    rank: new Map(entries.map((e, i) => [e.id, i])),
    categoryOf: new Map(entries.map((e) => [e.id, e.category])),
    categories,
  };
}

export const DEFAULT_CATALOG = buildCatalog();
