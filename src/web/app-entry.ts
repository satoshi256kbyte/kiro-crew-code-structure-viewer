// Kiro Crew の App の画面の入口(右パネルのタブ `ui/panel.mjs` と、App のページ `ui/index.mjs`)。
// ダッシュボードは、この ESM を、自分の React で描く(App Kit: panelTabs は iframe ではなく、同じ文書の中)。
// React の部品は、入れ物(div)を 1 つ作るだけ。中身は、Shadow DOM の中に、Preact の画面(AppRoot)を描く。
// Shadow DOM にするのは、画面の CSS が、ダッシュボードに漏れないように、ダッシュボードの CSS が、画面を崩さないようにするため。
import { render } from "preact";
import { h } from "preact";
import { readStoredTarget, targetKey } from "../core/app-target";
import { AppRoot } from "./AppRoot";
import css from "./style.css?inline";

interface ReactLike {
  createElement: (type: string, props: Record<string, unknown>) => unknown;
  useEffect: (fn: () => undefined | (() => void), deps: readonly unknown[]) => void;
  useRef: <T>(value: T) => { current: T };
  useState: <T>(value: T) => [T, (next: T) => void];
}
interface SdkLike {
  useAppInfo: () => { session?: { sessionKey: string } };
  useAppApi: () => { get: <T>(path: string) => Promise<T> };
}
interface HostModules {
  readonly react: ReactLike;
  readonly "@kirocrew/app-sdk": SdkLike;
}

/** Shadow DOM の中では `body` の指定が効かないので、入れ物に同じ指定をする。 */
const HOST_CSS =
  ":host{display:block;height:100%;background:#fff;color:#1f2328;font-family:system-ui,sans-serif}" +
  ".sabun-miru-root{margin:0.75rem 1rem}.source{display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center}";

const modules = (): HostModules =>
  (window as unknown as { __kirocrew_modules: HostModules }).__kirocrew_modules;

/** 覚えた選択を読む。ストレージが使えないときは、ないものとする。 */
function readChoice(key: string): string | null {
  try {
    return readStoredTarget(window.localStorage.getItem(key));
  } catch {
    return null;
  }
}
function writeChoice(key: string, path: string | null): void {
  try {
    if (path === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, path);
  } catch {
    // 覚えられなくても、今の選択は使える
  }
}

/** チャット(セッション)の作業フォルダー。チャットの記録の `project` を読む(`permissions.api` の `/api/chat/slots`)。 */
async function sessionDirectory(sdkApi: ReturnType<SdkLike["useAppApi"]>, sessionKey: string) {
  try {
    const slot = await sdkApi.get<{ project?: unknown }>(
      `/api/chat/slots/${encodeURIComponent(sessionKey)}?limit=1`,
    );
    return typeof slot.project === "string" && slot.project !== "" ? slot.project : null;
  } catch {
    return null;
  }
}

export default function SabunMiru(): unknown {
  const { react, "@kirocrew/app-sdk": sdk } = modules();
  const info = sdk.useAppInfo();
  const api = sdk.useAppApi();
  const sessionKey = info.session?.sessionKey ?? "";
  const storeKey = targetKey(sessionKey === "" ? "page" : sessionKey);
  const host = react.useRef<HTMLDivElement | null>(null);
  const [explicit, setExplicit] = react.useState<string | null>(readChoice(storeKey));
  const [session, setSession] = react.useState<string | null>(null);
  const [loading, setLoading] = react.useState<boolean>(sessionKey !== "");

  react.useEffect(() => {
    if (sessionKey === "") return undefined;
    let current = true;
    void sessionDirectory(api, sessionKey).then((dir) => {
      if (!current) return;
      setSession(dir);
      setLoading(false);
    });
    return () => {
      current = false;
    };
  }, [sessionKey]);

  react.useEffect(() => {
    const el = host.current;
    if (el === null) return undefined;
    const root = el.shadowRoot ?? el.attachShadow({ mode: "open" });
    if (root.querySelector("style") === null) {
      const style = document.createElement("style");
      style.textContent = `${HOST_CSS}\n${css}`;
      root.appendChild(style);
      const mount = document.createElement("div");
      mount.className = "sabun-miru-root";
      root.appendChild(mount);
    }
    const mount = root.querySelector(".sabun-miru-root");
    if (mount === null) return undefined;
    render(
      h(AppRoot, {
        explicit,
        session,
        sessionLoading: loading,
        onChoose: (path: string | null) => {
          writeChoice(storeKey, path);
          setExplicit(path);
        },
      }),
      mount,
    );
    return undefined;
  }, [explicit, session, loading, storeKey]);

  react.useEffect(() => {
    const el = host.current;
    return () => {
      const mount = el?.shadowRoot?.querySelector(".sabun-miru-root");
      if (mount) render(null, mount);
    };
  }, []);

  return react.createElement("div", { ref: host, style: { height: "100%", overflow: "auto" } });
}
