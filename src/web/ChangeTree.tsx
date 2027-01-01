// 変更ツリーの画面。文字は、Preact が文字として入れる(HTML として解釈させない。constitution II)。
import { useEffect, useState } from "preact/hooks";
import type { ChangeTreeResponse } from "../core/change-tree-service";
import type { ChangeStatus, LineCounts, TreeNode } from "../core/change-tree";
import type { DiffView } from "../core/file-diff";
import { ClassDiagramView } from "./ClassDiagram";
import { FileDiffView } from "./FileDiff";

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
  "no-target": "対象のリポジトリが指定されていません",
  "unknown-branch": "そのブランチは、手元にありません",
};

async function load(ref: string | null): Promise<State> {
  const query = ref === null ? "" : `?ref=${encodeURIComponent(ref)}`;
  try {
    const res = await fetch(`/api/change-tree${query}`);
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

function Nodes({
  nodes,
  openPath,
  onOpen,
}: {
  nodes: readonly TreeNode[];
  openPath: string | null;
  onOpen: (path: string) => void;
}) {
  return (
    <ul>
      {nodes.map((node) => (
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
            {node.kind === "file" && (
              <span class={`status ${node.status}`}>{STATUS_LABEL[node.status]}</span>
            )}
            <Lines lines={node.lines} />
          </div>
          {node.kind === "dir" && (
            <Nodes nodes={node.children} openPath={openPath} onOpen={onOpen} />
          )}
        </li>
      ))}
    </ul>
  );
}

export function ChangeTreeView() {
  const [ref, setRef] = useState<string | null>(new URLSearchParams(location.search).get("ref"));
  const [state, setState] = useState<State>({ kind: "loading" });
  const [openPath, setOpenPath] = useState<string | null>(null);
  const [view, setView] = useState<DiffView>("diff");

  useEffect(() => {
    let current = true;
    void load(ref).then((next) => {
      if (current) setState(next);
    });
    return () => {
      current = false;
    };
  }, [ref]);

  return (
    <main>
      <h1>Kiro Crew Code Structure Viewer</h1>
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
          <div class="tree" aria-label="変更ツリー">
            <Nodes nodes={data.changes.nodes} openPath={openPath} onOpen={onOpen} />
          </div>
          <ClassDiagramView branch={data.branch} />
          {openPath !== null && (
            <FileDiffView branch={data.branch} path={openPath} view={view} onView={onView} />
          )}
        </>
      )}
    </>
  );
}
