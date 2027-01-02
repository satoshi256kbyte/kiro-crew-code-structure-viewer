// 成果物の鮮度の案内の文。docs/機能-成果物の鮮度の案内.md の「知らせ方」のとおり。
// 「古いかもしれません」は、推測であり、断定ではない。コマンドは例で、Sabun-miru は動かさない(constitution VII)。
import type { FreshnessBasis, FreshnessState } from "../core/freshness";
import type { Language, ReportMetricId } from "../core/metrics";
import { TOOLS } from "./metric-text";

export const STALE_NOTICE =
  "このレポートは、コードの変更より前に作られたようです。テストなどを、もう一度実行してください。";
export const NOT_COVERED_NOTICE =
  "このレポートに、変えたファイルが入っていません。テストなどを、もう一度実行してください。";
export const GUESS_NOTE = "古いかもしれません(時刻からの推測です)";
export const EXAMPLE_NOTE =
  "これは例です。お使いの環境のやり方に合わせてください。Sabun-miru は実行しません";
export const CDK_STALE_NOTICE =
  "この cdk.out は、コードの変更より前に作られたようです。cdk synth を、もう一度実行してください。";
export const MAYBE_MARK = "かもしれない";
export const MAYBE_EXPLAIN =
  "このレポートは、コードの変更より前に作られたようです。数字は、古いかもしれません(時刻からの推測です)。";

export const noticeOf = (state: FreshnessState): string =>
  state === "stale" ? STALE_NOTICE : NOT_COVERED_NOTICE;

/** 「2027-01-02 08:00(UTC)」。日本語の画面でも、時刻帯で文字が変わらないよう、UTC で出す。 */
export const formatAt = (iso: string): string => `${iso.slice(0, 10)} ${iso.slice(11, 16)}(UTC)`;

/** 差を、分かりやすい単位で。 */
export function formatBehind(seconds: number): string {
  if (seconds < 60) return "1 分未満";
  if (seconds < 3600) return `${String(Math.round(seconds / 60))} 分`;
  if (seconds < 86_400) return `${String(Math.round(seconds / 3600))} 時間`;
  return `${String(Math.round(seconds / 86_400))} 日`;
}

export const BASIS_LABEL: Readonly<Record<FreshnessBasis, string>> = {
  modified: "ファイルの更新時刻",
  committed: "コミットの時刻",
};

/**
 * 例のコマンド。読んだレポートを作るツール(レポートのファイル名が、作り方の中にあるもの)。なければ、おすすめの先頭。
 * 案内するツールと同じ一覧(`TOOLS`)から選ぶ。
 */
export function exampleCommand(language: Language, metric: ReportMetricId, report: string): string {
  const name = report.slice(report.lastIndexOf("/") + 1);
  const tools = TOOLS[language][metric];
  return (tools.find((t) => t.report.includes(name)) ?? tools[0])?.report ?? "";
}
