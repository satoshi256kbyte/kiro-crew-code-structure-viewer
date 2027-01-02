// Kiro Crew の App(右パネルのタブ)で、どのフォルダーを開くかを決める。純粋な関数だけ。
// 優先の順: 1. 利用者がタブで選んだフォルダー 2. そのチャット(セッション)の作業フォルダー 3. なし(選ばせる)。

export type TargetSource = "explicit" | "session" | "none";

export interface AppTarget {
  readonly source: TargetSource;
  /** 開くフォルダーの絶対パス。`none` のときは null。 */
  readonly path: string | null;
}

const usable = (path: string | null | undefined): path is string =>
  typeof path === "string" && path.startsWith("/") && !path.includes("\0");

/**
 * チャットの一覧(`GET /api/chat/slots` の答え。配列)から、そのチャットの作業フォルダー(`project`)を取る。
 * 1 つのチャットの記録(`GET /api/chat/slots/<鍵>`)には `project` がないので、一覧を読む(Kiro Crew 0.18.0 の
 * `dashboard/slot_projection.py` の `to_dict` と、`chat_api/slot_detail.py`)。見つからない、形が違うときは null。
 */
export function sessionProjectOf(slots: unknown, sessionKey: string): string | null {
  if (!Array.isArray(slots) || sessionKey === "") return null;
  for (const slot of slots as unknown[]) {
    if (typeof slot !== "object" || slot === null) continue;
    const { key, project } = slot as { key?: unknown; project?: unknown };
    if (key !== sessionKey) continue;
    return usable(typeof project === "string" ? project : null) ? (project as string) : null;
  }
  return null;
}

/** 選んだフォルダー(あれば)、セッションの作業フォルダー(あれば)の順に決める。絶対パスでないものは、ないものとする。 */
export function chooseTarget(
  explicit: string | null | undefined,
  session: string | null | undefined,
): AppTarget {
  if (usable(explicit)) return { source: "explicit", path: explicit };
  if (usable(session)) return { source: "session", path: session };
  return { source: "none", path: null };
}

/** タブで選んだフォルダーを、セッションごとに、ブラウザに覚える鍵。 */
export const targetKey = (sessionKey: string): string => `rsv.app-target:${sessionKey}`;

/** 覚えた値を読む。壊れた値は、ないものとする。 */
export function readStoredTarget(raw: string | null): string | null {
  return usable(raw) && raw.length <= 4096 ? raw : null;
}

export interface Comparison {
  /** `plain`(ふつうのリポジトリ)か `linked`(作業ツリー)。 */
  readonly kind: "plain" | "linked";
  /** フォルダーの名前。 */
  readonly name: string;
  /** 選んだブランチ。切り離しで、ブランチを選んでいないときは null。 */
  readonly ref: string | null;
  /** 切り離しのときの、短いコミットの名前。 */
  readonly detached: string | null;
  /** 基準ブランチ。見つからないときは null。 */
  readonly base: string | null;
}

/** 何と何を比べているかの、1 行の文(例: `作業ツリー wt-x の feat/x ↔ 基準 main`)。 */
export function comparisonLabel(c: Comparison): string {
  const where = c.kind === "linked" ? `作業ツリー ${c.name}` : `フォルダー ${c.name}`;
  const head =
    c.ref ?? (c.detached === null ? "ブランチなし" : `コミット ${c.detached}(ブランチではない)`);
  const base = c.base === null ? "基準ブランチなし" : `基準 ${c.base}`;
  return `${where} の ${head} ↔ ${base}`;
}

/** どこから決めたかの、短い文。 */
export const SOURCE_TEXT: Readonly<Record<TargetSource, string>> = {
  explicit: "選んだフォルダー",
  session: "このチャットの作業フォルダー",
  none: "未選択",
};
