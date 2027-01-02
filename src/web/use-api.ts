// API を読み込む。ブランチが変わったら、読み直す。
import { useEffect, useState } from "preact/hooks";
import { useApiFetch, type ApiFetch } from "./api-fetch";

export type ApiState<T> =
  { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; data: T };

const ERROR_MESSAGE: Record<string, string> = {
  "unknown-branch": "そのブランチは、手元にありません",
};

async function load<T>(fetcher: ApiFetch, url: string): Promise<ApiState<T>> {
  try {
    const res = await fetcher(url);
    if (res.ok) return { kind: "ready", data: (await res.json()) as T };
    const body = (await res.json()) as { error?: string };
    return { kind: "error", message: ERROR_MESSAGE[body.error ?? ""] ?? "読み込めませんでした" };
  } catch {
    return { kind: "error", message: "読み込めませんでした" };
  }
}

export function useApi<T>(path: string, branch: string, extra = ""): ApiState<T> {
  const [state, setState] = useState<ApiState<T>>({ kind: "loading" });
  const fetcher = useApiFetch();
  useEffect(() => {
    let current = true;
    setState({ kind: "loading" });
    void load<T>(fetcher, `${path}?ref=${encodeURIComponent(branch)}${extra}`).then((next) => {
      if (current) setState(next);
    });
    return () => {
      current = false;
    };
  }, [path, branch, extra, fetcher]);
  return state;
}
