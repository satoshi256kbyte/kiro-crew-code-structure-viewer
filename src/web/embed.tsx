// Kiro Crew の枠(MCP Apps)の中の入口。ホストから、開く対象(`open_sabun_miru` の結果)を受け取って、変更ツリーを出す。
import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { PROBLEM_TEXT } from "../core/problem-text";
import type { Problem } from "../core/repo-layout";
import { ChangeTreeView } from "./ChangeTree";
import { ApiFetchContext, type ApiFetch } from "./api-fetch";
import { apiThroughHost, createHostBridge, type ToolResultParams } from "./host-bridge";
import "./style.css";

/** 枠の中では、`localStorage` が使えない(`null` のオリジン)。使えないときは、メモリの入れ物に換える(閉じると、初期に戻る)。 */
function ensureStorage(): void {
  try {
    window.localStorage.getItem("rsv.probe");
  } catch {
    const items = new Map<string, string>();
    const memory = {
      getItem: (key: string): string | null => items.get(key) ?? null,
      setItem: (key: string, value: string): void => {
        items.set(key, value);
      },
      removeItem: (key: string): void => {
        items.delete(key);
      },
    };
    Object.defineProperty(window, "localStorage", { value: memory, configurable: true });
  }
}

type Target =
  | { kind: "waiting" }
  | { kind: "problem"; message: string }
  | { kind: "open"; repo: string; ref: string | null };

export function targetOf(result: ToolResultParams): Target {
  const content = result.structuredContent;
  if (typeof content !== "object" || content === null) {
    return { kind: "problem", message: "開く対象を受け取れませんでした。開き直してください。" };
  }
  const { repo, ref, error } = content as { repo?: unknown; ref?: unknown; error?: unknown };
  if (typeof error === "string") {
    const message = (PROBLEM_TEXT as Record<string, string>)[error as Problem];
    return { kind: "problem", message: message ?? "開けませんでした。" };
  }
  if (typeof repo !== "string") {
    return { kind: "problem", message: "開く対象を受け取れませんでした。開き直してください。" };
  }
  return { kind: "open", repo, ref: typeof ref === "string" ? ref : null };
}

function Embed() {
  const [target, setTarget] = useState<Target>({ kind: "waiting" });
  const [fetcher, setFetcher] = useState<ApiFetch | null>(null);
  // API の呼び出しが読む「今開いているフォルダー」。子の読み込みより先に変わるよう、描くときに更新する
  const repo = useRef<string | null>(null);
  repo.current = target.kind === "open" ? target.repo : null;
  useEffect(() => {
    const bridge = createHostBridge({
      host: window.parent,
      hostWindow: window.parent,
      self: window,
      listen: (handler) => {
        // ホスト(親の窓)の origin。わかるときは、それ以外の origin のメッセージを捨てる(source の確かめは、host-bridge が行う)
        // Firefox は ancestorOrigins を持たない(そのときは、source の確かめだけ)
        const origins = (window.location as { ancestorOrigins?: DOMStringList }).ancestorOrigins;
        const hostOrigin = origins?.[0];
        window.addEventListener("message", (e) => {
          if (hostOrigin !== undefined && e.origin !== hostOrigin) return;
          handler({ source: e.source, data: e.data as unknown });
        });
      },
    });
    setFetcher(() => apiThroughHost(bridge, () => repo.current));
    bridge.onToolResult((result) => {
      setTarget(targetOf(result));
    });
    void bridge.start();
    // 高さを、ホストに知らせる(枠の大きさが、内容に合うように)
    const observer = new ResizeObserver(() => {
      window.parent.postMessage(
        {
          jsonrpc: "2.0",
          method: "ui/notifications/size-changed",
          params: { width: document.body.scrollWidth, height: document.body.scrollHeight },
        },
        "*",
      );
    });
    observer.observe(document.body);
    return () => {
      observer.disconnect();
    };
  }, []);

  if (target.kind === "waiting") {
    return (
      <main>
        <h1>Sabun-miru</h1>
        <p>読み込み中</p>
      </main>
    );
  }
  if (target.kind === "problem") {
    return (
      <main>
        <h1>Sabun-miru</h1>
        <p role="alert">{target.message}</p>
      </main>
    );
  }
  if (fetcher === null) return null;
  return (
    <ApiFetchContext.Provider value={fetcher}>
      <ChangeTreeView
        key={target.repo}
        initialRef={target.ref}
        onSelectWorktree={(id) => {
          setTarget({ kind: "open", repo: id, ref: null });
        }}
      />
    </ApiFetchContext.Provider>
  );
}

ensureStorage();
const root = document.getElementById("app");
if (root !== null) render(<Embed />, root);
