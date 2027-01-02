// 作業ツリーの一覧。リポジトリごとにまとめ、ブランチを付ける。文字は、Preact が文字として入れる(constitution II)。
// 切り替えられるのは、`onSelect` があり、サーバーが開ける(`selectable`)ものだけ。単体の画面では、一覧を見せるだけ。
import { useEffect, useState } from "preact/hooks";
import type { WorktreesResponse } from "../core/worktrees";
import { useApiFetch, type ApiFetch } from "./api-fetch";

async function load(fetcher: ApiFetch): Promise<WorktreesResponse | null> {
  try {
    const res = await fetcher("/api/worktrees");
    return res.ok ? ((await res.json()) as WorktreesResponse) : null;
  } catch {
    return null;
  }
}

/** 作業ツリーのブランチの表示。切り離しは、コミットの名前で示す。 */
export const labelOf = (entry: { ref: string | null; detached: string | null }): string =>
  entry.ref ?? (entry.detached === null ? "ブランチなし" : `コミット ${entry.detached}`);

export function WorktreePicker({ onSelect }: { onSelect?: (id: string) => void }) {
  const [state, setState] = useState<WorktreesResponse | null>(null);
  const fetcher = useApiFetch();
  useEffect(() => {
    let current = true;
    void load(fetcher).then((next) => {
      if (current) setState(next);
    });
    return () => {
      current = false;
    };
  }, [fetcher]);
  if (state === null || state.problem !== null || state.current === null) return null;
  const { current } = state;
  const many = state.repos.some((g) => g.worktrees.length > 1) || state.repos.length > 1;
  return (
    <>
      {current.detached !== null && (
        <p role="status" class="detached">
          {`ブランチではなく、コミット ${current.detached} を見ています`}
        </p>
      )}
      {many && (
        <section class="worktrees" aria-label="作業ツリー">
          {state.repos.map((group) => (
            <div key={group.name} class="worktree-group">
              <h2>{group.name}</h2>
              <ul>
                {group.worktrees.map((w) => (
                  <li key={w.id} aria-current={w.id === current.id ? "true" : undefined}>
                    {onSelect !== undefined && w.selectable && w.id !== current.id ? (
                      <button
                        type="button"
                        class="name"
                        onClick={() => {
                          onSelect(w.id);
                        }}
                      >
                        {w.name}
                      </button>
                    ) : (
                      <span class="name">{w.name}</span>
                    )}
                    <span class="badge worktree-ref">{labelOf(w)}</span>
                    {w.main && <span class="badge">元のフォルダー</span>}
                    {!w.selectable && onSelect !== undefined && (
                      <span class="badge">選べません</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
