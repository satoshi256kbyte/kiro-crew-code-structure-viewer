// 開いたファイルの差分の画面。文字は、Preact が文字として入れる(HTML として解釈させない。constitution II)。
import { useEffect, useState } from "preact/hooks";
import { useApiFetch, type ApiFetch } from "./api-fetch";
import type { DiffView } from "../core/file-diff";
import type { FileDiffResponse } from "../core/file-diff-service";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: FileDiffResponse };

const ERROR_MESSAGE: Record<string, string> = {
  "not-changed": "このファイルは、変更にありません",
  "unknown-branch": "そのブランチは、手元にありません",
};
const MARK = { context: " ", added: "+", removed: "-" } as const;
const REASON_MESSAGE = {
  binary: "中身が文字でないので、出せません",
  sensitive: "鍵や認証情報のファイルなので、中身は出しません",
} as const;

async function load(
  fetcher: ApiFetch,
  branch: string,
  path: string,
  view: DiffView,
): Promise<State> {
  const query = `?ref=${encodeURIComponent(branch)}&path=${encodeURIComponent(path)}&view=${view}`;
  try {
    const res = await fetcher(`/api/file-diff${query}`);
    if (res.ok) return { kind: "ready", data: (await res.json()) as FileDiffResponse };
    const body = (await res.json()) as { error?: string };
    return { kind: "error", message: ERROR_MESSAGE[body.error ?? ""] ?? "読み込めませんでした" };
  } catch {
    return { kind: "error", message: "読み込めませんでした" };
  }
}

function Body({ data }: { data: FileDiffResponse }) {
  if (data.reason !== null) return <p>{REASON_MESSAGE[data.reason]}</p>;
  if (data.hunks.length === 0) return <p>表示できる行の変更はありません</p>;
  return (
    <div class="hunks">
      {data.hunks.map((hunk, i) => (
        <div class="hunk" key={hunk.lines[0]?.newNo ?? hunk.lines[0]?.oldNo ?? i}>
          {i > 0 && <p class="gap">変更のない行を省きました</p>}
          {hunk.lines.map((line, j) => (
            <div class="line" data-kind={line.kind} key={j}>
              <span class="no old">{line.oldNo === null ? "" : String(line.oldNo)}</span>
              <span class="no new">{line.newNo === null ? "" : String(line.newNo)}</span>
              <span class="mark">{MARK[line.kind]}</span>
              <span class="text">{line.text}</span>
            </div>
          ))}
        </div>
      ))}
      {data.truncated && <p class="gap">行が多いので、5,000 行から後を省きました</p>}
    </div>
  );
}

export function FileDiffView({
  branch,
  path,
  view,
  onView,
}: {
  branch: string;
  path: string;
  view: DiffView;
  onView: (view: DiffView) => void;
}) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const fetcher = useApiFetch();

  useEffect(() => {
    let current = true;
    setState({ kind: "loading" });
    void load(fetcher, branch, path, view).then((next) => {
      if (current) setState(next);
    });
    return () => {
      current = false;
    };
  }, [branch, path, view, fetcher]);

  const canSwitch = state.kind === "ready" && state.data.reason === null;
  return (
    <section class="file" aria-label="ファイルの中身">
      <h2>{path}</h2>
      {canSwitch && (
        <div class="views" role="group" aria-label="出し方">
          {(
            [
              ["diff", "差分"],
              ["file", "ファイル全体"],
            ] as const
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              aria-pressed={view === value}
              onClick={() => {
                onView(value);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {state.kind === "loading" && <p>読み込み中</p>}
      {state.kind === "error" && <p role="alert">{state.message}</p>}
      {state.kind === "ready" && <Body data={state.data} />}
    </section>
  );
}
