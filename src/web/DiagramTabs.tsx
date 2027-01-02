// 図のタブ: 「クラス図」と「構成図」。構成図は、開いたときに読み込む(読まない人に、読む時間を使わせない)。
import { useState } from "preact/hooks";
import type { ClassDiagramResponse } from "../core/class-diagram-service";
import { ClassDiagramView } from "./ClassDiagram";
import { IacDiagramSection } from "./IacDiagram";
import type { ApiState } from "./use-api";

type Tab = "class" | "iac";

const TABS: readonly (readonly [Tab, string])[] = [
  ["class", "クラス図"],
  ["iac", "構成図"],
];

export function DiagramTabs({
  repo,
  branch,
  classDiagram,
}: {
  repo: string;
  branch: string;
  classDiagram: ApiState<ClassDiagramResponse>;
}) {
  const [tab, setTab] = useState<Tab>("class");
  return (
    <div class="diagram-tabs">
      <div role="tablist" aria-label="図の種類" class="tabs">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`diagram-tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`diagram-panel-${id}`}
            onClick={() => {
              setTab(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`diagram-panel-${tab}`} aria-labelledby={`diagram-tab-${tab}`}>
        {tab === "class" ? (
          <ClassDiagramView state={classDiagram} />
        ) : (
          <IacDiagramSection repo={repo} branch={branch} />
        )}
      </div>
    </div>
  );
}
