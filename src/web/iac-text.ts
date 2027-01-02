// 構成図の、画面に出す文。docs/機能-IaCの構成図.md の決まり(「図の見方」の説明の文は、そこに書かれたとおり)。
import type { DiagramResource, ResourceMark, ResourceState } from "../core/iac-diagram";

/** 「図の見方」の項目と、説明の文。 */
export const IAC_LEGEND = [
  [
    "box",
    "箱",
    "作られるもの(サーバー、ネットワーク、権限など)を表します。上に種類、下に名前が並びます。",
  ],
  [
    "line",
    "線",
    "あるものが、別のものを使っている関係です。使う側から使われる側へ、矢印で引かれます。",
  ],
  ["colors", "枠の色", "緑は追加、黄は更新、赤は削除、灰色は変更のないものです。"],
  [
    "permission",
    "🔒 権限",
    "だれが何をしてよいかの決めが、変わったことを表します。広がったときは赤、狭まったときは黄か緑です。",
  ],
  [
    "network",
    "🌐 通信経路",
    "どこからどこへ通信できるかの決めが、変わったことを表します。開いたときは赤、閉じたときは黄か緑です。",
  ],
  [
    "risk",
    "赤い背景",
    "権限が広がった、または通信の道が開いたものです。事故につながりやすいので、見直してください。",
  ],
] as const;

export const STATUS_TEXT: Readonly<Record<ResourceState, string>> = {
  added: "追加",
  modified: "更新",
  deleted: "削除",
  unchanged: "変更なし",
};

const MARK_TEXT: Readonly<Record<string, string>> = {
  "permission:widened":
    "権限が広がっています。だれが何をしてよいかの決めが、前より広くなりました。広すぎる権限は、事故や情報の漏れにつながります。必要な範囲に絞れないか、見直してください。",
  "permission:narrowed":
    "権限が狭まっています。だれが何をしてよいかの決めが、前より狭くなりました。",
  "network:widened":
    "通信の道が開いています。どこからどこへ通信できるかの決めが、前より開きました。インターネット全体から入れる決めは、外から狙われやすくなります。必要な相手だけに絞れないか、見直してください。",
  "network:narrowed":
    "通信の道が閉じています。どこからどこへ通信できるかの決めが、前より狭くなりました。",
};

/** 印にマウスを載せたときの説明。何が変わったか(理由)も、添える。 */
export function markTip(mark: ResourceMark): string {
  const base = MARK_TEXT[`${mark.category}:${mark.direction}`] ?? "";
  return mark.reasons.length === 0 ? base : `${base} 変わった所: ${mark.reasons.join("。")}。`;
}

export const MARK_SYMBOL: Readonly<Record<ResourceMark["category"], string>> = {
  permission: "🔒",
  network: "🌐",
};

export const NOTE_TEXT = {
  count: "数が決められないので、展開していません",
  "for-each": "for_each は、展開していません",
  dynamic: "動的なブロックは、読んでいません",
  unresolved: "値が決められないものを含みます(未解決)",
  macro: "変換(Transform)を使うので、展開したあとの姿とは違うことがあります",
} as const;

/** 箱の中の、短い断り。 */
export function memoOf(r: DiagramResource): string {
  const parts: string[] = [];
  if (r.kind === "module") parts.push(r.source ?? "(source 未解決)");
  if (r.count !== null) parts.push(`×${String(r.count)}`);
  if (r.notes.includes("count") || r.notes.includes("for-each")) parts.push("展開していません");
  if (r.notes.includes("dynamic")) parts.push("動的ブロック未読");
  if (r.notes.includes("unresolved")) parts.push("未解決あり");
  const text = parts.join(" ・ ");
  return text.length > 30 ? `${text.slice(0, 29)}…` : text;
}
