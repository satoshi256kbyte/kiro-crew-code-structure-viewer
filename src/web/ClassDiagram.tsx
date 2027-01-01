// クラス図の画面。文字は、Preact が文字として入れる(HTML として解釈させない。constitution II)。
import { useState } from "preact/hooks";
import type { ClassDiagramResponse } from "../core/class-diagram-service";
import { couplingChange, judge } from "../core/metrics";
import { BOX_WIDTH, layoutDiagram } from "./class-diagram-layout";
import { COUPLING_CHANGE_EXPLAIN, METRIC_EXPLAIN } from "./metric-text";
import type { ApiState } from "./use-api";

/** 「図の見方」の項目と、説明の文(docs/機能-クラス図.md の決まり)。 */
const LEGEND = [
  [
    "box",
    "箱",
    "クラスを表します。上にクラスの名前、下にそのクラスの機能(メソッド)の名前が並びます。",
  ],
  [
    "inherits",
    "継承の線",
    "あるクラスが、別のクラスを土台にして作られている関係です。子のクラスから親のクラスへ引かれ、親の側に白い三角が付きます。",
  ],
  [
    "uses",
    "利用の線",
    "あるクラスが、別のクラスを部品として使っている関係です。使う側から使われる側へ、点線の矢印で引かれます。",
  ],
  ["colors", "枠の色", "緑は追加、黄は更新、赤は削除、灰色は変更のないクラスです。"],
  [
    "marks",
    "メソッドの印",
    "箱の中のメソッド(機能)の名前の左に付く印です。緑の + は追加、黄の ~ は更新、赤の - は削除したメソッドです。印のないメソッドは、変わっていません。",
  ],
] as const;

/** メソッドの印の、記号と説明(docs/機能-メソッドの変更表示.md の決まり)。変更なしには、印がない。 */
const MARKS = {
  added: ["+", "追加したメソッド"],
  modified: ["~", "更新したメソッド"],
  deleted: ["-", "削除したメソッド"],
} as const;

function Legend() {
  const [active, setActive] = useState<string | null>(null);
  return (
    <div class="legend" role="group" aria-label="図の見方">
      <span class="legend-title">図の見方</span>
      {LEGEND.map(([key, label, text]) => (
        <span class="legend-item" key={key}>
          <button
            type="button"
            class={`legend-${key}`}
            aria-describedby={active === key ? `cd-tip-${key}` : undefined}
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
            <span class="tooltip" role="tooltip" id={`cd-tip-${key}`}>
              {text}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

/** バッジの枠の幅。全角の文字は 10、半角は 6 で見積もる(文字の大きさは 10px)。 */
const badgeWidth = (label: string): number => {
  let sum = 0;
  for (let i = 0; i < label.length; i += 1) sum += label.charCodeAt(i) > 0x7f ? 10 : 6;
  return sum + 14;
};

function CouplingBadge({
  c,
  coupling,
  described,
  show,
}: {
  c: ClassDiagramResponse["classes"][number];
  coupling: number;
  described: boolean;
  show: (id: string | null) => void;
}) {
  const change = couplingChange(coupling, c.baseCoupling);
  const label = `結合度 ${String(coupling)}${change === null ? "" : ` ${change.mark}`}`;
  const width = badgeWidth(label);
  return (
    <g
      class="coupling"
      data-tone={judge("coupling", coupling, c.baseCoupling)}
      role="button"
      tabindex={0}
      aria-label={
        change === null
          ? `結合度 ${String(coupling)}`
          : `結合度 ${String(coupling)}、${change.spoken}`
      }
      aria-describedby={described ? "cd-tip-coupling" : undefined}
      onMouseEnter={() => {
        show(c.id);
      }}
      onMouseLeave={() => {
        show(null);
      }}
      onFocus={() => {
        show(c.id);
      }}
      onBlur={() => {
        show(null);
      }}
    >
      <rect class="coupling-frame" x="4" y="3" width={width} height="17" rx="8.5" />
      <text x={4 + width / 2} y="15" text-anchor="middle">
        {label}
      </text>
    </g>
  );
}

function Diagram({ data }: { data: ClassDiagramResponse }) {
  const layout = layoutDiagram(data.classes, data.relations);
  const placed = new Map(layout.boxes.map((b) => [b.id, b]));
  // 結合度の説明は、箱の上に HTML で出す(SVG の中には、説明の枠を置けない)
  const [tip, setTip] = useState<string | null>(null);
  const tipBox = tip === null ? undefined : placed.get(tip);
  const tipClass = tip === null ? undefined : data.classes.find((c) => c.id === tip);
  const tipChange =
    tipClass === undefined || tipClass.coupling === null
      ? null
      : couplingChange(tipClass.coupling, tipClass.baseCoupling);
  return (
    <div class="diagram-scroll">
      {tipBox !== undefined && (
        <span
          class="tooltip coupling-tip"
          role="tooltip"
          id="cd-tip-coupling"
          style={{ left: `${String(tipBox.x + 10)}px`, top: `${String(tipBox.y + 32)}px` }}
        >
          {tipChange === null
            ? METRIC_EXPLAIN.coupling
            : `${METRIC_EXPLAIN.coupling}${COUPLING_CHANGE_EXPLAIN}`}
        </span>
      )}
      <svg
        role="img"
        aria-label="クラスの図"
        width={layout.width + 20}
        height={layout.height + 20}
        viewBox={`-10 -10 ${String(layout.width + 20)} ${String(layout.height + 20)}`}
      >
        <defs>
          <marker
            id="cd-inherits"
            viewBox="0 0 12 12"
            refX="12"
            refY="6"
            markerWidth="12"
            markerHeight="12"
            orient="auto"
          >
            <path d="M0,0 L12,6 L0,12 z" class="marker-inherits" />
          </marker>
          <marker
            id="cd-uses"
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
            class={`edge ${e.kind}`}
            data-kind={e.kind}
            data-from={e.from}
            data-to={e.to}
            x1={e.x1}
            y1={e.y1}
            x2={e.x2}
            y2={e.y2}
            marker-end={`url(#cd-${e.kind})`}
          />
        ))}
        {data.classes.map((c) => {
          const p = placed.get(c.id);
          if (p === undefined) return null;
          return (
            <g
              key={c.id}
              class="box"
              data-id={c.id}
              data-status={c.status}
              data-language={c.language}
              transform={`translate(${String(p.x)},${String(p.y)})`}
            >
              <title>{`${c.name}(${c.path})`}</title>
              <rect class={`frame ${c.status}`} width={BOX_WIDTH} height={p.height} rx="4" />
              {c.coupling !== null && (
                <CouplingBadge c={c} coupling={c.coupling} described={tip === c.id} show={setTip} />
              )}
              {c.kind === "interface" && (
                <text class="kind" x={BOX_WIDTH - 54} y="15">
                  インターフェース
                </text>
              )}
              <text class="name" x={BOX_WIDTH / 2} y="34">
                {c.name}
              </text>
              <line class="divider" x1="0" y1="44" x2={BOX_WIDTH} y2="44" />
              {c.methods.map((m, i) => {
                const mark = m.status === "unchanged" ? null : MARKS[m.status];
                return (
                  <g class="method-row" key={i} data-status={m.status}>
                    {mark !== null && (
                      <g class="mark-area">
                        <title>{mark[1]}</title>
                        <text
                          class={`mark ${m.status}`}
                          x="10"
                          y={60 + i * 18}
                          aria-label={mark[1]}
                        >
                          {mark[0]}
                        </text>
                      </g>
                    )}
                    <text class={`method ${m.status}`} x="24" y={60 + i * 18}>
                      {m.name}
                    </text>
                  </g>
                );
              })}
              {c.moreMethods > 0 && (
                <text class="more" x="10" y={60 + c.methods.length * 18}>
                  {`ほか ${String(c.moreMethods)} 個`}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Body({ data }: { data: ClassDiagramResponse }) {
  const { unsupportedFiles, unreadableFiles, truncated } = data.notes;
  return (
    <>
      {unsupportedFiles > 0 && (
        <p class="note">{`対応していない言語のファイル: ${String(unsupportedFiles)} 件`}</p>
      )}
      {unreadableFiles > 0 && (
        <p class="note">{`読めないファイル: ${String(unreadableFiles)} 件`}</p>
      )}
      {truncated && <p class="note">クラスが多いので、200 までを出しました</p>}
      {data.classes.length === 0 ? (
        <p>変更したファイルに、クラスはありません</p>
      ) : (
        <>
          <Legend />
          <Diagram data={data} />
        </>
      )}
    </>
  );
}

export function ClassDiagramView({ state }: { state: ApiState<ClassDiagramResponse> }) {
  return (
    <section class="class-diagram" aria-label="クラス図">
      <h2>クラス図</h2>
      {state.kind === "loading" && <p>読み込み中</p>}
      {state.kind === "error" && <p role="alert">{state.message}</p>}
      {state.kind === "ready" && <Body data={state.data} />}
    </section>
  );
}
