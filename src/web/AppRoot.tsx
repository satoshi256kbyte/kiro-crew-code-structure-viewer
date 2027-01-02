// Kiro Crew の App(右パネルのタブと、App のページ)の中身。開くフォルダーを決め、何と何を比べているかを出し、変更ツリーを出す。
// 文字は、Preact が文字として入れる(HTML として解釈させない。constitution II)。
import { useEffect, useMemo, useState } from "preact/hooks";
import { chooseTarget, comparisonLabel, SOURCE_TEXT, type Comparison } from "../core/app-target";
import type { WorktreeGroup } from "../core/worktrees";
import { ChangeTreeView } from "./ChangeTree";
import { ApiFetchContext, type ApiFetch } from "./api-fetch";
import { labelOf } from "./WorktreePicker";

/** App のバックエンドの、逆プロキシの道。 */
export const APP_API_BASE = "/apps/sabun-miru/api";

/** `/api/x?y=1` の形の呼び出しを、App のバックエンドへ、開くフォルダーを付けて送る。 */
export function appFetch(base: string, repo: string, send: ApiFetch): ApiFetch {
  return (url, init) => {
    const parsed = new URL(url, "http://sabun-miru.invalid");
    parsed.searchParams.set("repo", repo);
    return send(
      `${base}${parsed.pathname.replace(/^\/api/, "")}?${parsed.searchParams.toString()}`,
      {
        ...init,
        credentials: "same-origin",
      },
    );
  };
}

type Resolved =
  | { kind: "loading" }
  | { kind: "problem"; message: string }
  | { kind: "open"; repo: string; comparison: Comparison };

async function resolve(send: ApiFetch, base: string, path: string): Promise<Resolved> {
  try {
    const res = await send(`${base}/resolve?repo=${encodeURIComponent(path)}`, {
      credentials: "same-origin",
    });
    const body = (await res.json()) as Record<string, unknown>;
    if (!res.ok) return { kind: "problem", message: "読み込めませんでした" };
    if (typeof body["error"] === "string") {
      return {
        kind: "problem",
        message: typeof body["message"] === "string" ? body["message"] : "開けませんでした",
      };
    }
    return {
      kind: "open",
      repo: typeof body["repo"] === "string" ? body["repo"] : path,
      comparison: {
        kind: body["kind"] === "linked" ? "linked" : "plain",
        name: typeof body["folder"] === "string" ? body["folder"] : "",
        ref: typeof body["ref"] === "string" ? body["ref"] : null,
        detached: typeof body["detached"] === "string" ? body["detached"] : null,
        base: typeof body["base"] === "string" ? body["base"] : null,
      },
    };
  } catch {
    return { kind: "problem", message: "読み込めませんでした" };
  }
}

function RepoList({
  send,
  base,
  onChoose,
}: {
  send: ApiFetch;
  base: string;
  onChoose: (path: string) => void;
}) {
  const [repos, setRepos] = useState<readonly WorktreeGroup[] | null>(null);
  useEffect(() => {
    let current = true;
    void send(`${base}/repos`, { credentials: "same-origin" })
      .then(async (res) => (res.ok ? ((await res.json()) as { repos: WorktreeGroup[] }).repos : []))
      .catch(() => [])
      .then((next) => {
        if (current) setRepos(next);
      });
    return () => {
      current = false;
    };
  }, [send, base]);
  if (repos === null) return <p>読み込み中</p>;
  if (repos.length === 0) return <p>許す範囲の中に、リポジトリが見つかりません</p>;
  return (
    <section class="worktrees" aria-label="リポジトリ">
      {repos.map((group) => (
        <div key={group.name} class="worktree-group">
          <h2>{group.name}</h2>
          <ul>
            {group.worktrees.map((w) => (
              <li key={w.id}>
                {w.selectable ? (
                  <button
                    type="button"
                    class="name"
                    onClick={() => {
                      onChoose(w.id);
                    }}
                  >
                    {w.name}
                  </button>
                ) : (
                  <span class="name">{w.name}</span>
                )}
                <span class="badge worktree-ref">{labelOf(w)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function DirectoryField({ onChoose }: { onChoose: (path: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <form
      class="bar"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim() !== "") onChoose(value.trim());
      }}
    >
      <label>
        フォルダー
        <input
          type="text"
          value={value}
          placeholder="/home/you/work/repo"
          onInput={(e) => {
            setValue(e.currentTarget.value);
          }}
        />
      </label>
      <button type="submit">開く</button>
    </form>
  );
}

export interface AppRootProps {
  /** 利用者がタブで選んだフォルダー(覚えたもの)。 */
  readonly explicit: string | null;
  /** このチャットの作業フォルダー。わからないときは null。 */
  readonly session: string | null;
  /** 作業フォルダーを、まだ読んでいるか。 */
  readonly sessionLoading: boolean;
  /** 選んだ(null は、選んだものを外して、作業フォルダーに戻す)。 */
  readonly onChoose: (path: string | null) => void;
  /** 送る口(テストで差し替える)。 */
  readonly send?: ApiFetch;
  readonly base?: string;
}

export function AppRoot(props: AppRootProps) {
  const send = props.send ?? ((url: string, init?: RequestInit) => fetch(url, init));
  const base = props.base ?? APP_API_BASE;
  const target = chooseTarget(props.explicit, props.session);
  const [resolved, setResolved] = useState<Resolved>({ kind: "loading" });
  useEffect(() => {
    if (target.path === null) return;
    let current = true;
    setResolved({ kind: "loading" });
    void resolve(send, base, target.path).then((next) => {
      if (current) setResolved(next);
    });
    return () => {
      current = false;
    };
    // send は、描くたびに作り直しうるので、依存に入れない(base と、対象だけで読み直す)
  }, [base, target.path]);
  const fetcher = useMemo(
    () => (resolved.kind === "open" ? appFetch(base, resolved.repo, send) : null),
    [base, resolved],
  );

  return (
    <main>
      <h1>Sabun-miru</h1>
      {target.source === "none" ? (
        props.sessionLoading ? (
          <p>読み込み中</p>
        ) : (
          <>
            <p role="status">
              このチャットの作業フォルダーがわかりません。フォルダーを入れるか、下の一覧から選んでください。
            </p>
            <DirectoryField onChoose={props.onChoose} />
            <RepoList send={send} base={base} onChoose={props.onChoose} />
          </>
        )
      ) : (
        <>
          <p class="source" aria-label="比べているもの">
            <span class="badge">{SOURCE_TEXT[target.source]}</span>
            {resolved.kind === "open" && <span>{comparisonLabel(resolved.comparison)}</span>}
          </p>
          {target.source === "explicit" && (
            <button
              type="button"
              onClick={() => {
                props.onChoose(null);
              }}
            >
              このチャットの作業フォルダーに戻す
            </button>
          )}
          {resolved.kind === "loading" && <p>読み込み中</p>}
          {resolved.kind === "problem" && <p role="alert">{resolved.message}</p>}
          {resolved.kind === "open" && fetcher !== null && (
            <ApiFetchContext.Provider value={fetcher}>
              <ChangeTreeView
                key={resolved.repo}
                initialRef={null}
                onSelectWorktree={(id) => {
                  props.onChoose(id);
                }}
              />
            </ApiFetchContext.Provider>
          )}
          <details>
            <summary>別のフォルダーを開く</summary>
            <DirectoryField onChoose={props.onChoose} />
          </details>
        </>
      )}
    </main>
  );
}
