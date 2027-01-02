// 指標のファイルの表と、取れない指標の案内。文字は、Preact が文字として入れる(constitution II)。
import { useState } from "preact/hooks";
import type { ClassDiagramResponse } from "../core/class-diagram-service";
import {
  couplingChange,
  fileCouplings,
  judge,
  LANGUAGES,
  removedMark,
  REPORT_METRICS,
  type FileMetricId,
  type Language,
  type MetricId,
  type ReportMetricId,
} from "../core/metrics";
import {
  hiddenKey,
  hide,
  parseHidden,
  serializeHidden,
  show,
  snooze,
  storageKey,
  unsnooze,
} from "../core/metric-preferences";
import type { FileMetrics, MetricsResponse } from "../core/metrics-service";
import { useSnoozed } from "./use-snoozed";
import { Command } from "./Command";
import { FreshnessNotices, SnoozedList, snoozedLabel } from "./FreshnessNotice";
import { EXAMPLE_NOTE } from "./freshness-text";
import { HelpTip } from "./HelpTip";
import { MaybeMark, read, staleKeys, type UnavailableSet } from "./MetricBadges";
import { LANGUAGE_LABEL, METRIC_EXPLAIN, METRIC_LABEL, TOOLS, type Tool } from "./metric-text";
import type { ApiState } from "./use-api";

/** ブラウザに覚えた「使わない」の一覧。保存できない(禁止されている)ときも、画面の中では使える。 */
function useHidden(repo: string): [Set<string>, (next: Set<string>) => void] {
  const key = storageKey(repo);
  const [hidden, setHidden] = useState<Set<string>>(() => {
    try {
      return parseHidden(localStorage.getItem(key));
    } catch {
      return new Set();
    }
  });
  const update = (next: Set<string>): void => {
    setHidden(next);
    try {
      localStorage.setItem(key, serializeHidden(next));
    } catch {
      // 保存できなくても、この画面の間は、選びが効く
    }
  };
  return [hidden, update];
}

function Candidate({ tool, recommended }: { tool: Tool; recommended: boolean }) {
  return (
    <li class="candidate" data-tool={tool.name}>
      <span class="tool-name">{tool.name}</span>
      {recommended && <span class="recommended">おすすめ</span>}
      <Command label="入れ方" command={tool.install} owner={tool.name} />
      <Command label="レポートの作り方" command={tool.report} owner={tool.name} />
    </li>
  );
}

type Missing = { language: Language; metric: ReportMetricId };

function Guidance({
  missing,
  onHide,
}: {
  missing: readonly Missing[];
  onHide: (m: Missing) => void;
}) {
  if (missing.length === 0) return null;
  return (
    <section class="guidance" aria-label="指標の案内">
      <p class="guidance-summary">
        {`まだ出せない指標が ${String(missing.length)} 件あります。おすすめのツールがあります`}
      </p>
      {LANGUAGES.filter((l) => missing.some((m) => m.language === l)).map((language) => (
        <div class="guidance-language" key={language}>
          <h3>{LANGUAGE_LABEL[language]}</h3>
          {missing
            .filter((m) => m.language === language)
            .map((m) => (
              <div class="guidance-metric" key={m.metric} data-metric={m.metric}>
                <h4>{METRIC_LABEL[m.metric]}</h4>
                <ul>
                  {TOOLS[language][m.metric].map((tool, i) => (
                    <Candidate key={tool.name} tool={tool} recommended={i === 0} />
                  ))}
                </ul>
                <button
                  type="button"
                  class="hide-metric"
                  aria-label={`${LANGUAGE_LABEL[language]}の${METRIC_LABEL[m.metric]}を使わない`}
                  onClick={() => {
                    onHide(m);
                  }}
                >
                  使わない
                </button>
              </div>
            ))}
        </div>
      ))}
      <p class="example-note">{EXAMPLE_NOTE}</p>
    </section>
  );
}

function HiddenList({
  hidden,
  onShow,
}: {
  hidden: ReadonlySet<string>;
  onShow: (m: Missing) => void;
}) {
  const items = LANGUAGES.flatMap((language) =>
    REPORT_METRICS.filter((metric) => hidden.has(hiddenKey(language, metric))).map((metric) => ({
      language,
      metric,
    })),
  );
  if (items.length === 0) return null;
  return (
    <div class="hidden-metrics" role="group" aria-label="使わないと選んだ指標">
      <p>使わないと選んだ指標</p>
      <ul>
        {items.map((m) => (
          <li key={hiddenKey(m.language, m.metric)}>
            {`${LANGUAGE_LABEL[m.language]} の${METRIC_LABEL[m.metric]}`}
            <button
              type="button"
              aria-label={`${LANGUAGE_LABEL[m.language]}の${METRIC_LABEL[m.metric]}を戻す`}
              onClick={() => {
                onShow(m);
              }}
            >
              戻す
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** クラス図のクラスのうち、ファイルごとの、いちばん高い結合度と、基準の値。 */
function couplingByFile(
  diagram: ApiState<ClassDiagramResponse>,
): ReadonlyMap<string, { head: number; base: number | null }> | null {
  return diagram.kind === "ready" ? fileCouplings(diagram.data.classes) : null;
}

function CouplingCell({ value }: { value: { head: number; base: number | null } | undefined }) {
  if (value === undefined) return <td />;
  const change = couplingChange(value.head, value.base);
  return (
    <td>
      <span class="cell-value" data-tone={judge("coupling", value.head, value.base)}>
        {change === null ? String(value.head) : `${String(value.head)} ${change.mark}`}
      </span>
    </td>
  );
}

/** 表の列の順。結合度は、005 の列の番号を変えないため、複雑度の次のまま。 */
const TABLE_COLUMNS = [
  "coverage",
  "complexity",
  "coupling",
  "duplication",
  "lint",
  "todo",
] as const satisfies readonly MetricId[];

function MetricCell({
  metric,
  file,
  unavailable,
  stale,
}: {
  metric: FileMetricId;
  file: FileMetrics;
  unavailable: UnavailableSet;
  stale: ReadonlySet<string>;
}) {
  // 削除したファイルは、TODO の減り(▼N)だけを出す。ほかの欄は、空
  if (file.status === "deleted") {
    if (metric !== "todo") return <td />;
    const base = file.metrics.todo.base ?? 0;
    return (
      <td>
        <span class="cell-value" data-tone="green">
          {`${removedMark(base)} (基準 ${String(base)})`}
        </span>
      </td>
    );
  }
  const r = read(metric, file.metrics[metric], unavailable.has(`${file.language}:${metric}`));
  return (
    <td>
      <span class="cell-value" data-tone={r.tone}>
        {r.compareWithBase === null ? r.value : `${r.value} (${r.compareWithBase})`}
      </span>
      {stale.has(`${file.language}:${metric}`) && file.metrics[metric].head !== null && (
        <MaybeMark />
      )}
    </td>
  );
}

function MetricTable({
  data,
  unavailable,
  stale,
  diagram,
}: {
  data: MetricsResponse;
  unavailable: UnavailableSet;
  stale: ReadonlySet<string>;
  diagram: ApiState<ClassDiagramResponse>;
}) {
  const coupling = couplingByFile(diagram);
  return (
    <table class="metric-table" aria-label="ファイルごとの指標">
      <thead>
        <tr>
          <th scope="col">ファイル</th>
          {TABLE_COLUMNS.map((metric) => (
            <th scope="col" key={metric}>
              <HelpTip className="metric-help" metric={metric} text={METRIC_EXPLAIN[metric]}>
                <span class="metric-name">{METRIC_LABEL[metric]}</span>
              </HelpTip>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.files.map((file) => (
          <tr key={file.path} data-file={file.path}>
            <td class="file-name">{file.path}</td>
            {TABLE_COLUMNS.map((metric) =>
              metric === "coupling" ? (
                file.status === "deleted" ? (
                  <td key={metric} />
                ) : (
                  <CouplingCell key={metric} value={coupling?.get(file.path)} />
                )
              ) : (
                <MetricCell
                  key={metric}
                  metric={metric}
                  file={file}
                  unavailable={unavailable}
                  stale={stale}
                />
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function MetricsPanel({
  repo,
  metrics,
  diagram,
}: {
  repo: string;
  metrics: ApiState<MetricsResponse>;
  diagram: ApiState<ClassDiagramResponse>;
}) {
  const [hidden, setHidden] = useHidden(repo);
  const [snoozed, updateSnoozed] = useSnoozed(repo);
  return (
    <section class="metrics" aria-label="指標">
      <h2>指標</h2>
      {metrics.kind === "loading" && <p>読み込み中</p>}
      {metrics.kind === "error" && <p role="alert">{metrics.message}</p>}
      {metrics.kind === "ready" && (
        <Ready
          data={metrics.data}
          diagram={diagram}
          hidden={hidden}
          onChange={setHidden}
          snoozed={snoozed}
          onSnoozed={updateSnoozed}
        />
      )}
    </section>
  );
}

function Ready({
  data,
  diagram,
  hidden,
  onChange,
  snoozed,
  onSnoozed,
}: {
  data: MetricsResponse;
  diagram: ApiState<ClassDiagramResponse>;
  hidden: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  snoozed: ReadonlySet<string>;
  onSnoozed: (change: (now: Set<string>) => Set<string>) => void;
}) {
  // 「使わない」にした指標の知らせは、出さない
  const entries = data.freshness.filter((e) => !hidden.has(hiddenKey(e.language, e.metric)));
  const snoozedItems = entries
    .filter((e) => snoozed.has(hiddenKey(e.language, e.metric)))
    .map((e) => ({
      key: hiddenKey(e.language, e.metric),
      label: snoozedLabel(e.language, e.metric),
    }));
  const unavailable: UnavailableSet = new Set(
    data.unavailable.map((u) => hiddenKey(u.language, u.metric)),
  );
  const stale = staleKeys(data);
  const missing = data.unavailable.filter((u) => !hidden.has(hiddenKey(u.language, u.metric)));
  return (
    <>
      <Guidance
        missing={missing}
        onHide={(m) => {
          onChange(hide(hidden, hiddenKey(m.language, m.metric)));
        }}
      />
      <FreshnessNotices
        entries={entries}
        snoozed={snoozed}
        onSnooze={(key) => {
          onSnoozed((now) => snooze(now, key));
        }}
      />
      <SnoozedList
        items={snoozedItems}
        onRestore={(key) => {
          onSnoozed((now) => unsnooze(now, key));
        }}
      />
      <HiddenList
        hidden={hidden}
        onShow={(m) => {
          onChange(show(hidden, hiddenKey(m.language, m.metric)));
        }}
      />
      {data.notes.truncated && <p class="note">変更したファイルが多いので、300 までを出しました</p>}
      {data.files.length === 0 ? (
        <p>指標を出せるファイル(Python、TypeScript)の変更はありません</p>
      ) : (
        <MetricTable data={data} unavailable={unavailable} stale={stale} diagram={diagram} />
      )}
    </>
  );
}
