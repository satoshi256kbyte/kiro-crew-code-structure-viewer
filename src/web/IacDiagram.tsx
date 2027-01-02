// 構成図の画面。文字は、Preact が文字として入れる(HTML として解釈させない。constitution II)。
import { useEffect, useState } from "preact/hooks";
import type { DiagramResource, ResourceMark } from "../core/iac-diagram";
import type { IacDiagramResponse } from "../core/iac-diagram-service";
import { BOX_HEIGHT, BOX_WIDTH, layoutIac } from "./iac-layout";
import type { IacSource } from "../core/iac-model";
import { cdkSnoozeKey, snooze, unsnooze } from "../core/metric-preferences";
import { CdkStaleNotices, SnoozedList } from "./FreshnessNotice";
import { EXAMPLE_NOTE } from "./freshness-text";
import { useSnoozed } from "./use-snoozed";
import {
  CDK_GUIDE,
  fit,
  IAC_LEGEND,
  MARK_SYMBOL,
  markTip,
  memoOf,
  NOTE_TEXT,
  SOURCE_LABEL,
  STATUS_TEXT,
  synthCommand,
} from "./iac-text";
import type { ApiState } from "./use-api";
import { useApi } from "./use-api";

function Legend() {
  const [active, setActive] = useState<string | null>(null);
  return (
    <div class="legend" role="group" aria-label="図の見方">
      <span class="legend-title">図の見方</span>
      {IAC_LEGEND.map(([key, label, text]) => (
        <span class="legend-item" key={key}>
          <button
            type="button"
            class={`legend-${key}`}
            aria-describedby={active === key ? `iac-tip-${key}` : undefined}
            onMouseEnter={() => {
              setActive(key);
            }}
            onMouseLeave={() => {
              setActive(null);
            }}
            onFocus={() => {
              setActive(key);
            }}
            onBlur={() => {
              setActive(null);
            }}
          >
            {label}
          </button>
          {active === key && (
            <span class="tooltip" role="tooltip" id={`iac-tip-${key}`}>
              {text}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

/** 印(🔒、🌐)の位置。箱の右上に、右から並べる。 */
const markX = (index: number): number => BOX_WIDTH - 24 - index * 24;

const isWidened = (r: DiagramResource): boolean => r.marks.some((m) => m.direction === "widened");

interface Tip {
  readonly id: string;
  readonly mark: ResourceMark;
  readonly x: number;
  readonly y: number;
}

function Diagram({
  data,
  onlyRisk,
  selected,
  onSelect,
}: {
  data: IacDiagramResponse;
  onlyRisk: boolean;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const layout = layoutIac(
    data.resources.map((r) => r.id),
    data.edges,
  );
  const placed = new Map(layout.boxes.map((b) => [b.id, b]));
  const [tip, setTip] = useState<Tip | null>(null);
  return (
    <div class="diagram-scroll">
      {tip !== null && (
        <span
          class="tooltip iac-mark-tip"
          role="tooltip"
          id="iac-tip-mark"
          style={{ left: `${String(tip.x)}px`, top: `${String(tip.y)}px` }}
        >
          {markTip(tip.mark)}
        </span>
      )}
      <svg
        role="img"
        aria-label="構成の図"
        width={layout.width + 20}
        height={layout.height + 20}
        viewBox={`-10 -10 ${String(layout.width + 20)} ${String(layout.height + 20)}`}
      >
        <defs>
          <marker
            id="iac-uses"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="9"
            markerHeight="9"
            orient="auto"
          >
            <path d="M0,0 L10,5 L0,10" class="marker-uses" />
          </marker>
        </defs>
        {layout.edges.map((e) => (
          <line
            key={`${e.from}\0${e.to}`}
            class={`edge uses${onlyRisk ? " dim" : ""}`}
            data-from={e.from}
            data-to={e.to}
            x1={e.x1}
            y1={e.y1}
            x2={e.x2}
            y2={e.y2}
            marker-end="url(#iac-uses)"
          />
        ))}
        {data.resources.map((r) => {
          const p = placed.get(r.id);
          if (p === undefined) return null;
          const dim = onlyRisk && r.marks.length === 0;
          const toggle = (): void => {
            onSelect(selected === r.id ? null : r.id);
          };
          return (
            <g
              key={r.id}
              class={`box${dim ? " dim" : ""}${selected === r.id ? " selected" : ""}`}
              data-id={r.id}
              data-status={r.status}
              data-risk={isWidened(r) ? "widened" : undefined}
              data-dim={dim ? "true" : undefined}
              transform={`translate(${String(p.x)},${String(p.y)})`}
              role="button"
              tabindex={0}
              aria-pressed={selected === r.id}
              aria-label={`${r.type} ${r.name}(${STATUS_TEXT[r.status]})`}
              onClick={toggle}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  toggle();
                }
              }}
            >
              <title>{`${r.type}.${r.name}(${r.path})`}</title>
              <rect class={`frame ${r.status}`} width={BOX_WIDTH} height={BOX_HEIGHT} rx="4" />
              <rect class={`stripe ${r.status}`} width="6" height={BOX_HEIGHT} rx="2" />
              <text class="kind" x={BOX_WIDTH / 2} y="20">
                {fit(r.type, false)}
              </text>
              <text class="name" x={BOX_WIDTH / 2} y="42">
                {fit(r.name, true)}
              </text>
              <text class="memo" x={BOX_WIDTH / 2} y="61">
                {memoOf(r)}
              </text>
              {r.marks.map((m, i) => (
                <g
                  key={m.category}
                  class="iac-mark"
                  data-category={m.category}
                  data-direction={m.direction}
                  data-tone={m.tone}
                  role="button"
                  tabindex={0}
                  aria-label={markTip(m)}
                  aria-describedby={
                    tip?.id === `${r.id}:${m.category}` ? "iac-tip-mark" : undefined
                  }
                  transform={`translate(${String(markX(i))},2)`}
                  onClick={(e) => {
                    e.stopPropagation();
                  }}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                  }}
                  onMouseEnter={() => {
                    setTip({
                      id: `${r.id}:${m.category}`,
                      mark: m,
                      x: p.x + 10,
                      y: p.y + BOX_HEIGHT,
                    });
                  }}
                  onMouseLeave={() => {
                    setTip(null);
                  }}
                  onFocus={() => {
                    setTip({
                      id: `${r.id}:${m.category}`,
                      mark: m,
                      x: p.x + 10,
                      y: p.y + BOX_HEIGHT,
                    });
                  }}
                  onBlur={() => {
                    setTip(null);
                  }}
                >
                  <rect class="iac-mark-frame" width="20" height="20" rx="10" />
                  <text x="10" y="15" text-anchor="middle">
                    {MARK_SYMBOL[m.category]}
                  </text>
                </g>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Details({ r }: { r: DiagramResource }) {
  return (
    <section class="iac-details" aria-label="変更の中身">
      <h3>{`${r.type}.${r.name}`}</h3>
      <p class="note">{`${STATUS_TEXT[r.status]}(${r.path})`}</p>
      {r.kind === "module" && <p class="note">{`元の場所: ${r.source ?? "(決められません)"}`}</p>}
      {r.count !== null && <p class="note">{`数: ${String(r.count)}(展開せず、箱は 1 つです)`}</p>}
      {r.notes.map((n) => (
        <p class="note" key={n}>
          {NOTE_TEXT[n]}
        </p>
      ))}
      {r.marks.map((m) => (
        <p class="note iac-reason" key={m.category} data-tone={m.tone}>
          {`${MARK_SYMBOL[m.category]} ${m.reasons.join("。")}`}
        </p>
      ))}
      {r.changes.length === 0 ? (
        <p class="note">
          {r.status === "unchanged" ? "変わっていません" : "設定の中身の違いは、ありません"}
        </p>
      ) : (
        <table class="iac-changes">
          <thead>
            <tr>
              <th>設定の名前</th>
              <th>前</th>
              <th>後</th>
            </tr>
          </thead>
          <tbody>
            {r.changes.map((c) => (
              <tr key={c.name} data-name={c.name}>
                <th scope="row">{c.name}</th>
                {c.hidden ? (
                  <td colSpan={2} class="hidden-value">
                    値を伏せています
                  </td>
                ) : (
                  <>
                    <td class="before">{c.before ?? "(なし)"}</td>
                    <td class="after">{c.after ?? "(なし)"}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {r.moreChanges > 0 && <p class="note">{`ほか ${String(r.moreChanges)} 行`}</p>}
    </section>
  );
}

function Notes({ notes }: { notes: IacDiagramResponse["notes"] }) {
  return (
    <>
      {notes.secretFiles > 0 && (
        <p class="note">{`秘密を含みうるファイルは、読んでいません: ${String(notes.secretFiles)} 件`}</p>
      )}
      {notes.unreadableFiles > 0 && (
        <p class="note">{`読めないファイル: ${String(notes.unreadableFiles)} 件`}</p>
      )}
      {notes.truncated && <p class="note">リソースが多いので、200 までを出しました</p>}
      {notes.baseMissing && (
        <p class="note">
          基準の cdk.out がないので、差は比べていません(いまの構成だけを出しています)
        </p>
      )}
      {notes.unresolvedResources > 0 && (
        <p class="note">{`読み切れていないリソース: ${String(notes.unresolvedResources)} 件`}</p>
      )}
      {notes.dataSources > 0 && (
        <p class="note">{`データ: ${String(notes.dataSources)} 件は、箱にしていません`}</p>
      )}
    </>
  );
}

function CdkGuide({ dirs }: { dirs: readonly string[] }) {
  const [copied, setCopied] = useState<string | null>(null);
  return (
    <section class="iac-cdk-guide" aria-label="cdk.out の案内">
      <p>{CDK_GUIDE}</p>
      {dirs.map((dir) => {
        const command = synthCommand(dir);
        return (
          <p key={dir}>
            <code class="iac-command">{command}</code>{" "}
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(command).then(
                  () => {
                    setCopied(command);
                  },
                  () => {
                    setCopied("");
                  },
                );
              }}
            >
              コピー
            </button>
            {copied === command && <span role="status">コピーしました</span>}
            {copied === "" && (
              <span role="status">コピーできませんでした。選んでコピーしてください</span>
            )}
          </p>
        );
      })}
      <p class="example-note">{EXAMPLE_NOTE}</p>
    </section>
  );
}

function Body({ repo, data }: { repo: string; data: IacDiagramResponse }) {
  const [snoozed, updateSnoozed] = useSnoozed(repo);
  const [onlyRisk, setOnlyRisk] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const chosen = data.resources.find((r) => r.id === selected);
  const { permissionWidened, networkWidened } = data.summary;
  return (
    <>
      {permissionWidened > 0 && (
        <p class="iac-banner" role="alert" data-kind="permission">
          {`権限が広がった所が ${String(permissionWidened)} 件あります`}
        </p>
      )}
      {networkWidened > 0 && (
        <p class="iac-banner" role="alert" data-kind="network">
          {`通信経路が開いた所が ${String(networkWidened)} 件あります`}
        </p>
      )}
      <Notes notes={data.notes} />
      {data.source === "cdk" && (
        <>
          <CdkStaleNotices
            stale={data.notes.cdkOutStale}
            snoozed={snoozed}
            onSnooze={(key) => {
              updateSnoozed((now) => snooze(now, key));
            }}
          />
          <SnoozedList
            items={data.notes.cdkOutStale
              .filter((s) => snoozed.has(cdkSnoozeKey(s.dir)))
              .map((s) => ({ key: cdkSnoozeKey(s.dir), label: `cdk.out(フォルダー ${s.dir})` }))}
            onRestore={(key) => {
              updateSnoozed((now) => unsnooze(now, key));
            }}
          />
        </>
      )}
      {data.source === "cdk" && data.notes.cdkOutMissing.length > 0 && (
        <CdkGuide dirs={data.notes.cdkOutMissing} />
      )}
      {data.resources.length === 0 ? (
        data.source === "cdk" && data.notes.cdkOutMissing.length > 0 ? null : (
          <p>{`変更したファイルに、${SOURCE_LABEL[data.source ?? "terraform"]} はありません`}</p>
        )
      ) : (
        <>
          <Legend />
          <label class="iac-only-risk">
            <input
              type="checkbox"
              checked={onlyRisk}
              onChange={(e) => {
                setOnlyRisk(e.currentTarget.checked);
              }}
            />
            権限・通信経路の変化だけ強調
          </label>
          <Diagram data={data} onlyRisk={onlyRisk} selected={selected} onSelect={setSelected} />
          {chosen !== undefined && <Details r={chosen} />}
        </>
      )}
    </>
  );
}

function SourceSwitch({
  sources,
  current,
  onChange,
}: {
  sources: readonly IacSource[];
  current: IacSource | null;
  onChange: (source: IacSource) => void;
}) {
  if (sources.length < 2) return null;
  return (
    <div class="iac-sources" role="radiogroup" aria-label="形式">
      {sources.map((s) => (
        <label key={s}>
          <input
            type="radio"
            name="iac-source"
            checked={current === s}
            onChange={() => {
              onChange(s);
            }}
          />
          {SOURCE_LABEL[s]}
        </label>
      ))}
    </div>
  );
}

export function IacDiagramView({
  repo,
  state,
  sources = [],
  current = null,
  onSource = () => undefined,
}: {
  repo: string;
  state: ApiState<IacDiagramResponse>;
  sources?: readonly IacSource[];
  current?: IacSource | null;
  onSource?: (source: IacSource) => void;
}) {
  return (
    <section class="iac-diagram" aria-label="構成図">
      <h2>構成図</h2>
      <SourceSwitch sources={sources} current={current} onChange={onSource} />
      {state.kind === "loading" && <p>読み込み中</p>}
      {state.kind === "error" && <p role="alert">{state.message}</p>}
      {state.kind === "ready" && <Body repo={repo} data={state.data} />}
    </section>
  );
}

/** 構成図のタブを開いたときに、読み込む。形式の選びは、ブランチを替えると、初めに戻る。 */
export function IacDiagramSection({ repo, branch }: { repo: string; branch: string }) {
  const [choice, setChoice] = useState<{ branch: string; source: IacSource } | null>(null);
  const [known, setKnown] = useState<{ branch: string; sources: readonly IacSource[] } | null>(
    null,
  );
  const picked = choice !== null && choice.branch === branch ? choice.source : null;
  const state = useApi<IacDiagramResponse>(
    "/api/iac-diagram",
    branch,
    picked === null ? "" : `&source=${picked}`,
  );
  // 読み込み中も、切り替えを消さない(直前に読んだ、形式の一覧を使う)
  useEffect(() => {
    if (state.kind === "ready") setKnown({ branch, sources: state.data.sources });
  }, [state, branch]);
  const sources = known?.branch === branch ? known.sources : [];
  const current = picked ?? (state.kind === "ready" ? state.data.source : null);
  return (
    <IacDiagramView
      repo={repo}
      state={state}
      sources={sources}
      current={current}
      onSource={(source) => {
        setChoice({ branch, source });
      }}
    />
  );
}
