// 変更ツリーのファイルの行の、指標のバッジ。文字は、Preact が文字として入れる(constitution II)。
import type { FileMetrics, MetricValue } from "../core/metrics-service";
import {
  FILE_METRICS,
  diffOf,
  formatDiff,
  formatValue,
  judge,
  removedMark,
  shouldShowBadge,
  type FileMetricId,
  type Tone,
} from "../core/metrics";
import { HelpTip } from "./HelpTip";
import { METRIC_EXPLAIN, METRIC_LABEL } from "./metric-text";

/** 「言語:指標」の形の、レポートが読めなかった組の集まり。 */
export type UnavailableSet = ReadonlySet<string>;

export interface Reading {
  readonly tone: Tone;
  /** 数字の文字(取れないときは「未取得」か「不明」)。 */
  readonly value: string;
  /** 基準との比べ(「+25pt」など。基準が不明なときは「基準: 不明」)。数字がないときは null。 */
  readonly compare: string | null;
  /** 表の欄に出す、基準の数字つきの比べ。 */
  readonly compareWithBase: string | null;
}

/** 数字を、色と文字にする。取れないとき、レポートがなければ「未取得」、そのファイルの数字がなければ「不明」。 */
export function read(metric: FileMetricId, value: MetricValue, unavailable: boolean): Reading {
  if (value.head === null) {
    const text = unavailable ? "未取得" : "不明";
    return { tone: "gray", value: text, compare: null, compareWithBase: null };
  }
  const shown = formatValue(metric, value.head);
  if (value.base === null) {
    return {
      tone: judge(metric, value.head, null),
      value: shown,
      compare: "基準: 不明",
      compareWithBase: "基準: 不明",
    };
  }
  const diff = diffOf(metric, value.head, value.base) ?? 0;
  return {
    tone: judge(metric, value.head, value.base),
    value: shown,
    compare: formatDiff(metric, diff),
    compareWithBase: `基準 ${formatValue(metric, value.base)}、${formatDiff(metric, diff)}`,
  };
}

export function MetricBadges({
  file,
  unavailable,
}: {
  file: FileMetrics;
  unavailable: UnavailableSet;
}) {
  // 削除したファイルは、TODO の減り(▼N)だけを出す
  if (file.status === "deleted") {
    const base = file.metrics.todo.base ?? 0;
    return (
      <HelpTip className="badge metric-badge" metric="todo" tone="green" text={METRIC_EXPLAIN.todo}>
        {`${METRIC_LABEL.todo} ${removedMark(base)}`}
      </HelpTip>
    );
  }
  return (
    <>
      {FILE_METRICS.filter((metric) =>
        shouldShowBadge(metric, file.metrics[metric].head, file.metrics[metric].base),
      ).map((metric) => {
        const r = read(metric, file.metrics[metric], unavailable.has(`${file.language}:${metric}`));
        const text = `${METRIC_LABEL[metric]} ${r.value}${r.compare === null ? "" : ` (${r.compare})`}`;
        return (
          <HelpTip
            key={metric}
            className="badge metric-badge"
            metric={metric}
            tone={r.tone}
            text={METRIC_EXPLAIN[metric]}
          >
            {text}
          </HelpTip>
        );
      })}
    </>
  );
}
