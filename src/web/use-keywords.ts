// 注意キーワードの API を読む。編集した一覧は、本文で渡す(読むだけの POST)。
// 編集が変わったときは、前の答えを残したまま読み直す(設定の画面が、閉じたり、フォーカスを失ったりしないように)。
import { useEffect, useState } from "preact/hooks";
import { useApiFetch, type ApiFetch } from "./api-fetch";
import type { KeywordsResponse } from "../core/keywords-service";
import type { KeywordSettings } from "../core/keyword-settings";
import type { ApiState } from "./use-api";

async function post(
  fetcher: ApiFetch,
  branch: string,
  settings: KeywordSettings,
): Promise<ApiState<KeywordsResponse>> {
  try {
    const res = await fetcher(`/api/keywords?ref=${encodeURIComponent(branch)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ disabled: settings.disabled, custom: settings.custom }),
    });
    if (res.ok) return { kind: "ready", data: (await res.json()) as KeywordsResponse };
    return { kind: "error", message: "読み込めませんでした" };
  } catch {
    return { kind: "error", message: "読み込めませんでした" };
  }
}

export function useKeywords(branch: string, settings: KeywordSettings): ApiState<KeywordsResponse> {
  const [state, setState] = useState<ApiState<KeywordsResponse>>({ kind: "loading" });
  const fetcher = useApiFetch();
  const body = JSON.stringify(settings);
  useEffect(() => {
    let current = true;
    void post(fetcher, branch, JSON.parse(body) as KeywordSettings).then((next) => {
      if (current) setState(next);
    });
    return () => {
      current = false;
    };
  }, [branch, body, fetcher]);
  // ブランチが変わったときは、前のブランチの答えを見せない
  return state.kind === "ready" && state.data.branch !== branch ? { kind: "loading" } : state;
}
