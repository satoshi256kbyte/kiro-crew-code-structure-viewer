// ブランチ全体の、注意キーワードのまとめ。文字は、Preact が文字として入れる(constitution II)。
import type { KeywordsResponse } from "../core/keywords-service";
import { SUMMARY_CAP } from "../core/keywords";
import type { ApiState } from "./use-api";
import { KeywordList } from "./KeywordBadges";
import { categoryLabel } from "./keyword-text";

export function KeywordSummary({ state }: { state: ApiState<KeywordsResponse> }) {
  if (state.kind === "loading") return null;
  if (state.kind === "error") {
    return <p role="alert">注意キーワードを読み込めませんでした</p>;
  }
  const { summary, notes } = state.data;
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
    </section>
  );
}
