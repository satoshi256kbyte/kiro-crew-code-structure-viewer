// API を読む。枠(Kiro Crew)の中では、ホストへの呼び出しに差し替える(src/web/host-bridge.ts)。外では、`fetch`。
export type ApiFetch = (url: string, init?: RequestInit) => Promise<Response>;

let override: ApiFetch | null = null;

/** 枠の中で、呼び出しの送り先を差し替える。 */
export function setApiFetch(next: ApiFetch | null): void {
  override = next;
}

export function apiFetch(url: string, init?: RequestInit): Promise<Response> {
  return override === null ? fetch(url, init) : override(url, init);
}
