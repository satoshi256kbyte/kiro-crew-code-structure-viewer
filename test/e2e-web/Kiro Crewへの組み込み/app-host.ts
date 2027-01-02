// E2E 用の、ダッシュボードの代わり(ブラウザで動く)。React の代わりに preact/compat を、`window.__kirocrew_modules` に置き、
// App の画面(ui/index.mjs)の既定の export を描く。本物のダッシュボード(React)ではない(spec.md の Not Verified)。
import * as compat from "preact/compat";

const params = new URLSearchParams(location.search);
const sessionKey = params.get("session") ?? "";

const sdk = {
  useAppInfo: () => (sessionKey === "" ? {} : { session: { sessionKey } }),
  useAppApi: () => ({
    get: async (path: string): Promise<unknown> => {
      const res = await fetch(path);
      if (!res.ok) throw new Error(`API ${String(res.status)}`);
      return res.json();
    },
  }),
};
(window as unknown as { __kirocrew_modules: unknown }).__kirocrew_modules = {
  react: compat,
  "@kirocrew/app-sdk": sdk,
};

// 道は、実行のときに決まる(型の検査では、解決しない)
const entry = "/apps/sabun-miru/ui/index.mjs";
const mod = (await import(/* @vite-ignore */ entry)) as {
  default: compat.FunctionComponent;
};
const root = document.getElementById("root");
if (root !== null) compat.render(compat.createElement(mod.default, {}), root);
