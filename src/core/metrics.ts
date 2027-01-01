// 指標の定義と、目安、色の決め方。ここには、ファイルの読み書きも、画面の文字もない。
// 指標を足すときは、`MetricId` と `METRICS` に 1 行ずつ足す(docs/機能-指標.md、specs/005-metrics-core/plan.md)。

export const METRIC_IDS = [
  "coverage",
  "complexity",
  "coupling",
  "duplication",
  "lint",
  "todo",
] as const;
export type MetricId = (typeof METRIC_IDS)[number];

/** ファイルごとに、既存のレポートから読む指標。案内と「使わない」の対象。TODO は、文字を数えるので、入らない。 */
export const REPORT_METRICS = [
  "coverage",
  "complexity",
  "duplication",
  "lint",
] as const satisfies readonly MetricId[];
export type ReportMetricId = (typeof REPORT_METRICS)[number];

/** ファイルごとの指標。結合度は、クラスごとにクラス図から数えるので、ここに入らない。 */
export const FILE_METRICS = [...REPORT_METRICS, "todo"] as const satisfies readonly MetricId[];
export type FileMetricId = (typeof FILE_METRICS)[number];

/** 指標を出す言語。 */
export const LANGUAGES = ["python", "typescript"] as const;
export type Language = (typeof LANGUAGES)[number];

export type Level = "good" | "caution" | "bad";
export type Tone = "green" | "yellow" | "red" | "gray";

export interface MetricDefinition {
  /** 高いほど良いとき true。 */
  readonly higherIsBetter: boolean;
  /** 「良い」の境の値(この値を含む)。 */
  readonly good: number;
  /** 「注意」の境の値(この値を含む)。これを超えて悪い方は「悪い」。 */
  readonly caution: number;
  /** 差を比べるときの、小数の桁数。 */
  readonly decimals: number;
}

/** 一般的な目安。プロジェクトによって、適した値は違う。 */
export const METRICS: Readonly<Record<MetricId, MetricDefinition>> = {
  coverage: { higherIsBetter: true, good: 80, caution: 60, decimals: 1 },
  complexity: { higherIsBetter: false, good: 10, caution: 20, decimals: 0 },
  coupling: { higherIsBetter: false, good: 5, caution: 9, decimals: 0 },
  // 3% 未満が良い、5% 未満が注意(小数第 1 位で比べるので、2.9 と 4.9 が境)
  duplication: { higherIsBetter: false, good: 2.9, caution: 4.9, decimals: 1 },
  lint: { higherIsBetter: false, good: 0, caution: 9, decimals: 0 },
  // TODO に目安はない(judge が、変化がないときは灰色にする)。ここの値は使わない
  todo: { higherIsBetter: false, good: 0, caution: 0, decimals: 0 },
};

/** 数字を、目安に当てはめる。 */
export function levelOf(id: MetricId, value: number): Level {
  const def = METRICS[id];
  if (def.higherIsBetter) {
    if (value >= def.good) return "good";
    return value >= def.caution ? "caution" : "bad";
  }
  if (value <= def.good) return "good";
  return value <= def.caution ? "caution" : "bad";
}

/** 選んだブランチと基準の差。指標の桁で丸める(向きを入れ替えても、大きさは同じ)。どちらかがなければ null。 */
export function diffOf(id: MetricId, head: number | null, base: number | null): number | null {
  if (head === null || base === null) return null;
  const scale = 10 ** METRICS[id].decimals;
  const diff = head - base;
  return (Math.sign(diff) * Math.round(Math.abs(diff) * scale)) / scale;
}

const LEVEL_TONE: Record<Level, Tone> = { good: "green", caution: "yellow", bad: "red" };

/**
 * バッジの色。基準があり、差があるときは、向きに沿った変化(悪化は赤、改善は緑)。
 * 同じか基準が不明なときは、目安。数字がないときは灰色。
 */
export function judge(id: MetricId, head: number | null, base: number | null): Tone {
  if (head === null) return "gray";
  const diff = diffOf(id, head, base);
  if (diff !== null && diff !== 0) {
    return diff > 0 === METRICS[id].higherIsBetter ? "green" : "red";
  }
  return id === "todo" ? "gray" : LEVEL_TONE[levelOf(id, head)];
}

/** 削除したファイルの TODO の見せ方。基準の数 N を `▼N` にする(docs/機能-指標の残り.md の「削除したファイルの TODO」)。 */
export const removedMark = (base: number): string => `▼${String(base)}`;

/** 基準があり、差が 0 でないとき true(丸めた差で見る)。 */
const changed = (id: MetricId, head: number, base: number | null): boolean => {
  const diff = diffOf(id, head, base);
  return diff !== null && diff !== 0;
};

/**
 * 変更ツリーの行に、バッジを出すか。カバレッジと複雑度は、数字があれば出す(005)。
 * 重複コードは 5% 以上か変わったとき、リントは 1 件以上か変わったとき、TODO は変わったときだけ。数字がなければ、出さない。
 */
export function shouldShowBadge(
  id: FileMetricId,
  head: number | null,
  base: number | null,
): boolean {
  if (head === null) return id === "coverage" || id === "complexity";
  switch (id) {
    case "duplication":
      return head >= DUPLICATION_BADGE_FROM || changed(id, head, base);
    case "lint":
      return head >= 1 || changed(id, head, base);
    case "todo":
      return changed(id, head, base);
    default:
      return true;
  }
}

/** 重複コードのバッジを、変化がなくても出す境の割合(%)。 */
const DUPLICATION_BADGE_FROM = 5;

const PERCENT: ReadonlySet<MetricId> = new Set<MetricId>(["coverage", "duplication"]);

/** 数字の文字。カバレッジと重複コードは % を付ける。 */
export const formatValue = (id: MetricId, value: number): string =>
  PERCENT.has(id) ? `${String(value)}%` : String(value);

/** 差の文字。正は `+`、負は `-`、0 は `±`。カバレッジと重複コードは、ポイント(pt)を付ける。 */
export function formatDiff(id: MetricId, diff: number): string {
  const sign = diff > 0 ? "+" : diff < 0 ? "-" : "±";
  return `${sign}${String(Math.abs(diff))}${PERCENT.has(id) ? "pt" : ""}`;
}

/** 結合度の、基準からの変化の見せ方。基準がない(null)、または数えられないときは null。 */
export function couplingChange(
  head: number,
  base: number | null,
): { mark: string; spoken: string } | null {
  const diff = diffOf("coupling", head, base);
  if (diff === null) return null;
  if (diff > 0) return { mark: `▲${String(diff)}`, spoken: `基準より ${String(diff)} 増えた` };
  if (diff < 0) return { mark: `▼${String(-diff)}`, spoken: `基準より ${String(-diff)} 減った` };
  return { mark: "±0", spoken: "基準と同じ" };
}

/**
 * ファイルごとの結合度。head は、そのファイルのクラスの結合度の最大。base は、基準の結合度があるクラスの最大(なければ null)。
 * 結合度が null のクラス(変更のないファイルから足したクラス)は入れない。
 */
export function fileCouplings(
  classes: readonly { path: string; coupling: number | null; baseCoupling: number | null }[],
): Map<string, { head: number; base: number | null }> {
  const out = new Map<string, { head: number; base: number | null }>();
  for (const c of classes) {
    if (c.coupling === null) continue;
    const known = out.get(c.path);
    const base =
      c.baseCoupling === null ? (known?.base ?? null) : Math.max(c.baseCoupling, known?.base ?? 0);
    out.set(c.path, { head: Math.max(c.coupling, known?.head ?? 0), base });
  }
  return out;
}
