// 変更ツリーの画面。文字は、Preact が文字として入れる(HTML として解釈させない。constitution II)。
import { useEffect, useState } from "preact/hooks";
import { useApiFetch, type ApiFetch } from "./api-fetch";
import type { ChangeTreeResponse } from "../core/change-tree-service";
import type { ChangeStatus, LineCounts, TreeNode } from "../core/change-tree";
import type { DiffView } from "../core/file-diff";
import type { ClassDiagramResponse } from "../core/class-diagram-service";
import type { FileMetrics, MetricsResponse } from "../core/metrics-service";
import { hiddenKey } from "../core/metric-preferences";
import { DiagramTabs } from "./DiagramTabs";
import { FileDiffView } from "./FileDiff";
import type { KeywordCount } from "../core/keywords";
import { sortByOrder } from "../core/keyword-order";
import { KeywordBadges } from "./KeywordBadges";
import { KeywordSummary } from "./KeywordSummary";
import { MetricBadges, staleKeys, type UnavailableSet } from "./MetricBadges";
import { MetricsPanel } from "./MetricsPanel";
import { useKeywordPrefs } from "./use-keyword-prefs";
import { useKeywords } from "./use-keywords";
import { useApi } from "./use-api";
import { WorktreePicker } from "./WorktreePicker";
import { PROBLEM_TEXT } from "../core/problem-text";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: ChangeTreeResponse };

const STATUS_LABEL: Record<ChangeStatus, string> = {
  added: "追加",
  modified: "更新",
  deleted: "削除",
};
const ERROR_MESSAGE: Record<string, string> = {
  ...PROBLEM_TEXT,
  "no-target": "対象のリポジトリが指定されていません",
  "unknown-branch": "そのブランチは、手元にありません",
};

async function load(fetcher: ApiFetch, ref: string | null): Promise<State> {
  const query = ref === null ? "" : `?ref=${encodeURIComponent(ref)}`;
  try {
    const res = await fetcher(`/api/change-tree${query}`);
    if (res.ok) return { kind: "ready", data: (await res.json()) as ChangeTreeResponse };
    const body = (await res.json()) as { error?: string };
    return { kind: "error", message: ERROR_MESSAGE[body.error ?? ""] ?? "読み込めませんでした" };
  } catch {
    return { kind: "error", message: "読み込めませんでした" };
  }
}

function Lines({ lines }: { lines: LineCounts | null }) {
  if (lines === null) return null;
  return (
    <>
      <span class="add">{`+${String(lines.additions)}`}</span>
      <span class="del">{`-${String(lines.deletions)}`}</span>
    </>
  );
}

/** ファイルごとの指標(ファイルの行に、バッジで出す)。読み込み中や失敗のときは、出さない。 */
interface Badges {
  readonly files: ReadonlyMap<string, FileMetrics>;
  readonly unavailable: UnavailableSet;
  /** 古いかもしれないレポートの、「言語:指標」。数字に「かもしれない」の印を付ける。 */
  readonly stale: UnavailableSet;
  /** ファイルごとの注意キーワード。 */
  readonly keywords: ReadonlyMap<string, readonly KeywordCount[]>;
  /** 今の、分類の順(説明の位置に使う)。 */
  readonly order: readonly string[];
}

function Nodes({
  nodes,
  openPath,
  onOpen,
  badges,
}: {
  nodes: readonly TreeNode[];
  openPath: string | null;
  onOpen: (path: string) => void;
  badges: Badges;
}) {
  return (
    <ul>
      {nodes.map((node) => {
        const file = node.kind === "file" ? badges.files.get(node.path) : undefined;
        const keywords = node.kind === "file" ? badges.keywords.get(node.path) : undefined;
        return (
          <li key={node.path}>
            <div class={`row ${node.kind}`} data-path={node.path}>
              {node.kind === "file" ? (
                <button
                  type="button"
                  class="name"
                  aria-pressed={openPath === node.path}
                  onClick={() => {
                    onOpen(node.path);
                  }}
                >
                  {node.name}
                </button>
              ) : (
                <span class="name">{node.name}</span>
              )}
              <Lines lines={node.lines} />
              {node.kind === "file" && (
                <span class={`status badge ${node.status}`}>{STATUS_LABEL[node.status]}</span>
              )}
              {file !== undefined && (
                <MetricBadges file={file} unavailable={badges.unavailable} stale={badges.stale} />
              )}
              {keywords !== undefined && <KeywordBadges keywords={keywords} order={badges.order} />}
            </div>
            {node.kind === "dir" && (
              <Nodes nodes={node.children} openPath={openPath} onOpen={onOpen} badges={badges} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function ChangeTreeView({
  initialRef,
  onSelectWorktree,
}: {
  /** 最初に見るブランチ。なければ、URL の `ref`。 */
  initialRef?: string | null;
  /** 作業ツリーを切り替える(Kiro Crew の枠の中だけ)。 */
  onSelectWorktree?: (id: string) => void;
} = {}) {
  const [ref, setRef] = useState<string | null>(
    initialRef === undefined ? new URLSearchParams(location.search).get("ref") : initialRef,
  );
  const [state, setState] = useState<State>({ kind: "loading" });
  const [openPath, setOpenPath] = useState<string | null>(null);
  const fetcher = useApiFetch();
  const [view, setView] = useState<DiffView>("diff");

  useEffect(() => {
    let current = true;
    void load(fetcher, ref).then((next) => {
      if (current) setState(next);
    });
    return () => {
      current = false;
    };
  }, [ref, fetcher]);

  return (
    <main>
      <h1>Sabun-miru</h1>
      <WorktreePicker {...(onSelectWorktree === undefined ? {} : { onSelect: onSelectWorktree })} />
      {state.kind === "loading" && <p>読み込み中</p>}
      {state.kind === "error" && <p role="alert">{state.message}</p>}
      {state.kind === "ready" && (
        <Ready
          data={state.data}
          openPath={openPath}
          view={view}
          onSelect={(name) => {
            setOpenPath(null);
            setRef(name);
          }}
          onOpen={setOpenPath}
          onView={setView}
        />
      )}
    </main>
  );
}

function Ready({
  data,
  openPath,
  view,
  onSelect,
  onOpen,
  onView,
}: {
  data: ChangeTreeResponse;
  openPath: string | null;
  view: DiffView;
  onSelect: (name: string) => void;
  onOpen: (path: string) => void;
  onView: (view: DiffView) => void;
}) {
  if (data.branch === null) return <p>ブランチがありません</p>;
  return (
    <>
      <div class="bar">
        <label>
          ブランチ
          <select
            value={data.branch}
            onChange={(e) => {
              onSelect(e.currentTarget.value);
            }}
          >
            {data.branches.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
        {data.base !== null && <span>{`基準ブランチ: ${data.base}`}</span>}
      </div>
      {data.base === null || data.changes === null ? (
        <p>基準ブランチが見つかりません</p>
      ) : data.changes.totals.files === 0 ? (
        <p>変更はありません</p>
      ) : (
        <>
          <p class="totals" aria-label="合計">
            <span>{`変更したファイル: ${String(data.changes.totals.files)}`}</span>
            <span class="add">{`+${String(data.changes.totals.additions)}`}</span>
            <span class="del">{`-${String(data.changes.totals.deletions)}`}</span>
          </p>
          <Changes
            data={data}
            nodes={data.changes.nodes}
            branch={data.branch}
            openPath={openPath}
            view={view}
            onOpen={onOpen}
            onView={onView}
          />
        </>
      )}
    </>
  );
}

/** 変更があるときの、ツリー、指標、クラス図、差分。指標とクラス図は、ブランチごとに 1 度だけ読む。 */
function Changes({
  data,
  nodes,
  branch,
  openPath,
  view,
  onOpen,
  onView,
}: {
  data: ChangeTreeResponse;
  nodes: readonly TreeNode[];
  branch: string;
  openPath: string | null;
  view: DiffView;
  onOpen: (path: string) => void;
  onView: (view: DiffView) => void;
}) {
  const metrics = useApi<MetricsResponse>("/api/metrics", branch);
  const diagram = useApi<ClassDiagramResponse>("/api/class-diagram", branch);
  const prefs = useKeywordPrefs();
  const keywords = useKeywords(branch, prefs.settings);
  const keywordMap: Badges["keywords"] =
    keywords.kind === "ready"
      ? new Map(keywords.data.files.map((f) => [f.path, sortByOrder(f.keywords, prefs.order)]))
      : new Map();
  const badges: Badges =
    metrics.kind === "ready"
      ? {
          files: new Map(metrics.data.files.map((f) => [f.path, f])),
          unavailable: new Set(
            metrics.data.unavailable.map((u) => hiddenKey(u.language, u.metric)),
          ),
          stale: staleKeys(metrics.data),
          keywords: keywordMap,
          order: prefs.order,
        }
      : {
          files: new Map(),
          unavailable: new Set(),
          stale: new Set(),
          keywords: keywordMap,
          order: prefs.order,
        };
  return (
    <>
      <div class="tree" aria-label="変更ツリー">
        <Nodes nodes={nodes} openPath={openPath} onOpen={onOpen} badges={badges} />
      </div>
      <KeywordSummary state={keywords} prefs={prefs} />
      <MetricsPanel repo={data.repo} metrics={metrics} diagram={diagram} />
      <DiagramTabs repo={data.repo} branch={branch} classDiagram={diagram} />
      {openPath !== null && (
        <FileDiffView branch={branch} path={openPath} view={view} onView={onView} />
      )}
    </>
  );
}
