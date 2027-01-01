// 注意キーワードのバッジと、省略の押しボタン。文字は、Preact が文字として入れる(constitution II)。
import { useState } from "preact/hooks";
import { formatChange, pickTop, ROW_CAP, toneOf, type KeywordCount } from "../core/keywords";
import { HelpTip } from "./HelpTip";
import { explainKeyword } from "./keyword-text";

export function KeywordBadge({ item, order }: { item: KeywordCount; order: readonly string[] }) {
  return (
    <HelpTip
      className="badge keyword-badge"
      metric={item.keyword}
      tone={toneOf(item.head, item.base)}
      text={explainKeyword(item.category, order)}
    >
      {`${item.keyword} ${String(item.head)} ${formatChange(item.head, item.base)}`}
    </HelpTip>
  );
}

/** 危険度の順の上位だけを出し、省略があれば「ほか N 件を省略」を出す。押すと、全部と、上位だけを切り替える。 */
export function KeywordList({
  items,
  cap,
  order,
  category,
}: {
  items: readonly KeywordCount[];
  cap: number;
  /** 今の、分類の順(説明の位置に使う)。 */
  order: readonly string[];
  /** 分類の名前を、バッジの前に出すときの、文字の取り方。 */
  category?: (item: KeywordCount) => string;
}) {
  const [expanded, setExpanded] = useState(false);
  const { shown } = pickTop(items, expanded ? items.length : cap);
  const hidden = pickTop(items, cap).omitted;
  return (
    <>
      {shown.map((item) => (
        <span key={item.keyword} class="keyword-item">
          {category !== undefined && <span class="keyword-category">{category(item)}</span>}
          <KeywordBadge item={item} order={order} />
        </span>
      ))}
      {hidden > 0 && (
        <button
          type="button"
          class="keyword-more"
          aria-expanded={expanded}
          onClick={() => {
            setExpanded(!expanded);
          }}
        >
          {expanded ? "上位だけ表示" : `ほか ${String(hidden)} 件を省略`}
        </button>
      )}
    </>
  );
}

/** ファイルの行の、注意キーワード(上位 3 つ)。 */
export function KeywordBadges({
  keywords,
  order,
}: {
  keywords: readonly KeywordCount[];
  order: readonly string[];
}) {
  return <KeywordList items={keywords} cap={ROW_CAP} order={order} />;
}
