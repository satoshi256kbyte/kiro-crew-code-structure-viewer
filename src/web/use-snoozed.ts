// 「いまは気にしない」と選んだ鮮度の知らせを、ブラウザ(localStorage)に覚える。サーバーにも、対象のリポジトリにも、書かない(constitution I、VI)。
// 指標の知らせと、cdk.out の知らせは、同じ鍵に入る。別々の部品から書いても、消し合わないよう、書く前に読み直す。
import { useState } from "preact/hooks";
import { parseSnoozed, serializeSnoozed, snoozeStorageKey } from "../core/metric-preferences";

function load(key: string): Set<string> {
  try {
    return parseSnoozed(localStorage.getItem(key));
  } catch {
    return new Set();
  }
}

/** 覚えた一覧と、更新の関数。保存できない(禁止されている)ときも、画面の中では使える。 */
export function useSnoozed(
  repo: string,
): [Set<string>, (change: (now: Set<string>) => Set<string>) => void] {
  const key = snoozeStorageKey(repo);
  const [snoozed, setSnoozed] = useState<Set<string>>(() => load(key));
  const update = (change: (now: Set<string>) => Set<string>): void => {
    // ほかの部品が書いた分を失わないよう、覚えた値と、この画面の値を合わせてから変える
    const next = change(new Set([...load(key), ...snoozed]));
    setSnoozed(next);
    try {
      localStorage.setItem(key, serializeSnoozed(next));
    } catch {
      // 保存できなくても、この画面の間は、選びが効く
    }
  };
  return [snoozed, update];
}
