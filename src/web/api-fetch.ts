// API を読む口。枠(Kiro Crew の MCP App)や、Kiro Crew の App の右パネルの中では、呼び出しの送り先を差し替える。
// 右パネルのタブは、チャットごとに、同じ束が同時に動くので、差し替えは、画面の木ごとに、context で渡す。
import { createContext } from "preact";
import { useContext } from "preact/hooks";

export type ApiFetch = (url: string, init?: RequestInit) => Promise<Response>;

const browserFetch: ApiFetch = (url, init) => fetch(url, init);

export const ApiFetchContext = createContext<ApiFetch>(browserFetch);

/** 今の画面の木の、API の口。差し替えがなければ、`fetch`。 */
export const useApiFetch = (): ApiFetch => useContext(ApiFetchContext);
