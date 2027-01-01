// 注意キーワードの設定の画面: 危険度の順を変える、キーワードを足す、外す、初期に戻す。
// 文字は、Preact が文字として入れる(constitution II)。順と編集は、ブラウザに覚える(use-keyword-prefs.ts)。
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { ENTRIES } from "../core/keyword-catalog";
import { moveCategory } from "../core/keyword-order";
import {
  CUSTOM_PREFIX,
  checkCustom,
  type CustomKeyword,
  type CustomLanguage,
} from "../core/keyword-settings";
import { ADD_HELP, SETTINGS_ERROR_TEXT, categoryLabel } from "./keyword-text";
import type { KeywordPrefs } from "./use-keyword-prefs";

const NEW_CATEGORY = "__new";
const LANGUAGE_LABEL: Readonly<Record<CustomLanguage, string>> = {
  all: "すべて",
  python: "Python",
  typescript: "TypeScript",
};

/** 危険度の順の一覧。「上へ」「下へ」のボタンで動かす(ドラッグだけの操作は作らない)。 */
function OrderPanel({ prefs }: { prefs: KeywordPrefs }) {
  const list = useRef<HTMLOListElement>(null);
  const pending = useRef<{ id: string; direction: "up" | "down" } | null>(null);
  const { order } = prefs;

  // 動かすと、要素が入れ替わって、フォーカスが外れる。動かした分類の、同じボタンへ戻す(押せなくなったら、反対のボタン)
  useEffect(() => {
    const target = pending.current;
    if (target === null) return;
    pending.current = null;
    const find = (direction: string): HTMLButtonElement | null =>
      list.current?.querySelector<HTMLButtonElement>(
        `button[data-move="${direction}"][data-category="${CSS.escape(target.id)}"]`,
      ) ?? null;
    const same = find(target.direction);
    const opposite = find(target.direction === "up" ? "down" : "up");
    (same !== null && !same.disabled ? same : opposite)?.focus();
  });

  const move = (id: string, direction: "up" | "down"): void => {
    pending.current = { id, direction };
    prefs.setOrder(moveCategory(order, id, direction === "up" ? -1 : 1));
  };

  return (
    <div class="keyword-panel">
      <p class="keyword-help">
        上のものほど、危険度が高い順です。変えた順は、行、まとめ、省略のすべてに使います。
      </p>
      <ol class="keyword-order" aria-label="危険度の順" ref={list}>
        {order.map((id, index) => {
          const label = categoryLabel(id);
          return (
            <li key={id} data-category={id}>
              <span class="order-no">{String(index + 1)}</span>
              <span class="order-label">{label}</span>
              <button
                type="button"
                data-move="up"
                data-category={id}
                aria-label={`${label}を上へ`}
                disabled={index === 0}
                onClick={() => {
                  move(id, "up");
                }}
              >
                上へ
              </button>
              <button
                type="button"
                data-move="down"
                data-category={id}
                aria-label={`${label}を下へ`}
                disabled={index === order.length - 1}
                onClick={() => {
                  move(id, "down");
                }}
              >
                下へ
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** キーワードを足す欄と、キーワードの一覧(外す、戻す、削除)。 */
function EditPanel({ prefs }: { prefs: KeywordPrefs }) {
  const id = useId();
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [language, setLanguage] = useState<CustomLanguage>("all");
  const [category, setCategory] = useState<string>("os-command");
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { settings, catalog } = prefs;

  const add = (event: Event): void => {
    event.preventDefault();
    const item: CustomKeyword = {
      keyword: name,
      category: category === NEW_CATEGORY ? `${CUSTOM_PREFIX}${newName.trim()}` : category,
      language,
      text,
    };
    const problem = checkCustom(settings, item);
    if (problem !== null) {
      setError(SETTINGS_ERROR_TEXT[problem]);
      return;
    }
    setError(null);
    prefs.setSettings({
      ...settings,
      custom: [...settings.custom, { ...item, keyword: name.trim() }],
    });
    setName("");
    setText("");
    setNewName("");
    if (category === NEW_CATEGORY) setCategory(item.category);
  };

  const toggleStandard = (keyword: string): void => {
    const off = settings.disabled.includes(keyword);
    prefs.setSettings({
      ...settings,
      disabled: off
        ? settings.disabled.filter((d) => d !== keyword)
        : [...settings.disabled, keyword],
    });
  };
  const removeCustom = (keyword: string): void => {
    prefs.setSettings({
      ...settings,
      custom: settings.custom.filter((c) => c.keyword !== keyword),
    });
  };

  return (
    <div class="keyword-panel">
      <form onSubmit={add} noValidate>
        <fieldset class="keyword-add">
          <legend>キーワードを足す</legend>
          <p class="keyword-help" id={`${id}-help`}>
            {ADD_HELP.join("")}
          </p>
          <div class="keyword-fields">
            <label for={`${id}-name`}>名前</label>
            <input
              id={`${id}-name`}
              type="text"
              value={name}
              onInput={(e) => {
                setName(e.currentTarget.value);
              }}
            />
            <label for={`${id}-text`}>探す文字</label>
            <input
              id={`${id}-text`}
              type="text"
              value={text}
              aria-describedby={`${id}-help`}
              onInput={(e) => {
                setText(e.currentTarget.value);
              }}
            />
            <label for={`${id}-language`}>言語</label>
            <select
              id={`${id}-language`}
              value={language}
              onChange={(e) => {
                setLanguage(e.currentTarget.value as CustomLanguage);
              }}
            >
              {(Object.keys(LANGUAGE_LABEL) as CustomLanguage[]).map((l) => (
                <option key={l} value={l}>
                  {LANGUAGE_LABEL[l]}
                </option>
              ))}
            </select>
            <label for={`${id}-category`}>分類</label>
            <select
              id={`${id}-category`}
              value={category}
              onChange={(e) => {
                setCategory(e.currentTarget.value);
              }}
            >
              {catalog.categories.map((c) => (
                <option key={c} value={c}>
                  {categoryLabel(c)}
                </option>
              ))}
              <option value={NEW_CATEGORY}>新しい分類</option>
            </select>
            {category === NEW_CATEGORY && (
              <>
                <label for={`${id}-new`}>新しい分類の名前</label>
                <input
                  id={`${id}-new`}
                  type="text"
                  value={newName}
                  onInput={(e) => {
                    setNewName(e.currentTarget.value);
                  }}
                />
              </>
            )}
          </div>
          {error !== null && (
            <p class="keyword-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit">足す</button>
        </fieldset>
      </form>
      <div class="keyword-catalog" aria-label="キーワードの一覧" role="group">
        {prefs.order.map((c) => {
          const standard = ENTRIES.filter((e) => e.category === c);
          const mine = settings.custom.filter((k) => k.category === c);
          if (standard.length + mine.length === 0) return null;
          return (
            <section key={c} aria-label={`${categoryLabel(c)}のキーワード`}>
              <h4>{categoryLabel(c)}</h4>
              <ul>
                {standard.map((e) => {
                  const off = settings.disabled.includes(e.id);
                  return (
                    <li key={e.id} data-keyword={e.id} data-off={off ? "true" : undefined}>
                      <span class="kw-name">{e.id}</span>
                      {off && <span class="kw-state">外している</span>}
                      <button
                        type="button"
                        aria-label={`${e.id}を${off ? "戻す" : "外す"}`}
                        onClick={() => {
                          toggleStandard(e.id);
                        }}
                      >
                        {off ? "戻す" : "外す"}
                      </button>
                    </li>
                  );
                })}
                {mine.map((k) => (
                  <li key={k.keyword} data-keyword={k.keyword} data-custom="true">
                    <span class="kw-name">{k.keyword}</span>
                    <span class="kw-state">自分で足した</span>
                    <span class="kw-detail">{`${LANGUAGE_LABEL[k.language]}、探す文字: ${k.text}`}</span>
                    <button
                      type="button"
                      aria-label={`${k.keyword}を削除`}
                      onClick={() => {
                        removeCustom(k.keyword);
                      }}
                    >
                      削除
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** 「初期に戻す」の確認。失われるものと、取り消しがないことを書く。 */
function ConfirmReset({ prefs, onDone }: { prefs: KeywordPrefs; onDone: () => void }) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancel.current?.focus();
  }, []);
  const orderChanged = prefs.order.join("\n") !== prefs.catalog.categories.join("\n");
  const added = prefs.settings.custom.length;
  const removed = prefs.settings.disabled.length;
  return (
    <div class="keyword-confirm" role="alertdialog" aria-label="初期に戻す" aria-modal="false">
      <p>初期に戻すと、次のものが失われます。</p>
      <ul>
        {orderChanged && <li>危険度の順の変更</li>}
        {added > 0 && <li>{`足したキーワード ${String(added)} 件`}</li>}
        {removed > 0 && <li>{`外したキーワード ${String(removed)} 件`}</li>}
      </ul>
      <p>取り消しはできません(戻すには、もう一度、自分で設定します)。</p>
      <button
        type="button"
        onClick={() => {
          prefs.reset();
          onDone();
        }}
      >
        はい、初期に戻す
      </button>
      <button type="button" ref={cancel} onClick={onDone}>
        やめる
      </button>
    </div>
  );
}

export function KeywordOrderEditor({ prefs }: { prefs: KeywordPrefs }) {
  const [orderOpen, setOrderOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const resetButton = useRef<HTMLButtonElement>(null);
  const close = (): void => {
    setConfirming(false);
    resetButton.current?.focus();
  };
  return (
    <div class="keyword-tools">
      <div class="keyword-tool-buttons">
        <button
          type="button"
          aria-expanded={orderOpen}
          onClick={() => {
            setOrderOpen(!orderOpen);
          }}
        >
          危険度の順を変える
        </button>
        <button
          type="button"
          aria-expanded={editOpen}
          onClick={() => {
            setEditOpen(!editOpen);
          }}
        >
          キーワードを足す、外す
        </button>
        <button
          type="button"
          ref={resetButton}
          disabled={!prefs.changed}
          onClick={() => {
            setConfirming(true);
          }}
        >
          初期に戻す
        </button>
      </div>
      {confirming && <ConfirmReset prefs={prefs} onDone={close} />}
      {orderOpen && <OrderPanel prefs={prefs} />}
      {editOpen && <EditPanel prefs={prefs} />}
    </div>
  );
}
