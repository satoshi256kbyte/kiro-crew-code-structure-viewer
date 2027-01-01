// 注意キーワードの、利用者の設定(分類の順と、キーワードの編集)を、ブラウザの localStorage に覚える。
// サーバーにも、対象のリポジトリにも、書かない(constitution I、VI)。保存できないときは、その画面を開いている間だけ有効にする。
import { useState } from "preact/hooks";
import { readOrder, serializeOrder } from "../core/keyword-order";
import {
  EMPTY_SETTINGS,
  buildCatalog,
  readSettings,
  serializeSettings,
  type Catalog,
  type KeywordSettings,
} from "../core/keyword-settings";

export const ORDER_KEY = "rsv.keyword-order";
export const SETTINGS_KEY = "rsv.keyword-settings";

function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function save(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // 保存できなくても、画面は使える(このページを開いている間だけ、有効)
  }
}

export interface KeywordPrefs {
  readonly settings: KeywordSettings;
  /** 編集を反映した、数える一覧。 */
  readonly catalog: Catalog;
  /** 今の、分類の順(自分の分類を含む)。 */
  readonly order: readonly string[];
  /** 初期から変わっているか(順か、編集)。 */
  readonly changed: boolean;
  readonly setSettings: (next: KeywordSettings) => void;
  readonly setOrder: (next: readonly string[]) => void;
  /** 順と編集を、まとめて初期に戻す。 */
  readonly reset: () => void;
}

export function useKeywordPrefs(): KeywordPrefs {
  const [settings, setSettingsState] = useState<KeywordSettings>(() =>
    readSettings(load(SETTINGS_KEY)),
  );
  const [rawOrder, setRawOrder] = useState<string | null>(() => load(ORDER_KEY));
  const catalog = buildCatalog(settings);
  const order = readOrder(rawOrder, catalog.categories);
  const changed =
    serializeSettings(settings) !== null || serializeOrder(order, catalog.categories) !== null;
  return {
    settings,
    catalog,
    order,
    changed,
    setSettings(next) {
      save(SETTINGS_KEY, serializeSettings(next));
      setSettingsState(next);
    },
    setOrder(next) {
      const raw = serializeOrder(next, catalog.categories);
      save(ORDER_KEY, raw);
      setRawOrder(raw);
    },
    reset() {
      save(SETTINGS_KEY, null);
      save(ORDER_KEY, null);
      setSettingsState(EMPTY_SETTINGS);
      setRawOrder(null);
    },
  };
}
