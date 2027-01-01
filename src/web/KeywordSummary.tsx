// ブランチ全体の、注意キーワードのまとめと、設定(順、足す、外す、初期に戻す)。文字は、Preact が文字として入れる(constitution II)。
import type { KeywordsResponse } from "../core/keywords-service";
import { sortByOrder } from "../core/keyword-order";
import { SUMMARY_CAP } from "../core/keywords";
import type { ApiState } from "./use-api";
import { KeywordList } from "./KeywordBadges";
import { KeywordOrderEditor } from "./KeywordOrderEditor";
import { categoryLabel } from "./keyword-text";
import type { KeywordPrefs } from "./use-keyword-prefs";

export function KeywordSummary({
  state,
  prefs,
}: {
  state: ApiState<KeywordsResponse>;
  prefs: KeywordPrefs;
}) {
  if (state.kind === "loading") return null;
  if (state.kind === "error") {
    return <p role="alert">注意キーワードを読み込めませんでした</p>;
  }
  const { notes } = state.data;
  const summary = sortByOrder(state.data.summary, prefs.order);
  return (
    <section class="keywords" aria-label="注意キーワード">
      <h2>注意キーワード</h2>
      {summary.length === 0 ? (
        <p>注意キーワードはありません</p>
      ) : (
        <div class="keyword-list">
          <KeywordList
            items={summary}
            cap={SUMMARY_CAP}
            order={prefs.order}
            category={(i) => categoryLabel(i.category)}
          />
        </div>
      )}
      {notes.unreadableFiles > 0 && (
        <p class="keyword-note">{`数えられなかったファイル: ${String(notes.unreadableFiles)}`}</p>
      )}
      {notes.truncated && (
        <p class="keyword-note">変更が多いため、先頭の 300 ファイルだけを数えました</p>
      )}
      <KeywordOrderEditor prefs={prefs} />
    </section>
  );
}
