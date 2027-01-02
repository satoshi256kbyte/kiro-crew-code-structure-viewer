// 成果物(指標のレポート、cdk.out)が、古いかもしれないときの知らせ。docs/機能-成果物の鮮度の案内.md。
// 推測であることを書き、コマンドは例として出す。実行のボタンは、ない(constitution VII)。文字は、Preact が文字として入れる(constitution II)。
import type { CdkOutStale, FreshnessEntry } from "../core/freshness";
import { LANGUAGES, REPORT_METRICS, type Language, type ReportMetricId } from "../core/metrics";
import { cdkSnoozeKey, hiddenKey } from "../core/metric-preferences";
import { Command } from "./Command";
import {
  BASIS_LABEL,
  CDK_STALE_NOTICE,
  EXAMPLE_NOTE,
  GUESS_NOTE,
  exampleCommand,
  formatAt,
  formatBehind,
  noticeOf,
} from "./freshness-text";
import { LANGUAGE_LABEL, METRIC_LABEL } from "./metric-text";

function Detail({
  what,
  basis,
  at,
  sourceAt,
  behind,
}: {
  what: string;
  basis: FreshnessEntry["basis"];
  at: string;
  sourceAt: string | null;
  behind: number | null;
}) {
  return (
    <p class="freshness-detail">
      {`${what}: ${formatAt(at)}(${BASIS_LABEL[basis]})`}
      {sourceAt !== null && `。いちばん新しい変更: ${formatAt(sourceAt)}`}
      {behind !== null && `。変更の ${formatBehind(behind)}前にできました`}
    </p>
  );
}

function Example({ command, owner }: { command: string; owner: string }) {
  return (
    <>
      <Command label="コマンドの例" command={command} owner={owner} />
      <p class="example-note">{EXAMPLE_NOTE}</p>
    </>
  );
}

/** 古いかもしれないレポートの知らせ。言語ごと、指標ごと。「いまは気にしない」にした組は、出さない。 */
export function FreshnessNotices({
  entries,
  snoozed,
  onSnooze,
}: {
  entries: readonly FreshnessEntry[];
  snoozed: ReadonlySet<string>;
  onSnooze: (key: string) => void;
}) {
  const shown = entries.filter((e) => !snoozed.has(hiddenKey(e.language, e.metric)));
  if (shown.length === 0) return null;
  return (
    <section class="guidance freshness" aria-label="成果物の鮮度の案内">
      {LANGUAGES.filter((l) => shown.some((e) => e.language === l)).map((language) => (
        <div class="guidance-language" key={language}>
          <h3>{LANGUAGE_LABEL[language]}</h3>
          {REPORT_METRICS.flatMap((metric) =>
            shown
              .filter((e) => e.language === language && e.metric === metric)
              .map((e) => (
                <div
                  class="guidance-metric freshness-notice"
                  key={metric}
                  data-metric={metric}
                  data-state={e.state}
                >
                  <h4>{METRIC_LABEL[metric]}</h4>
                  <p>{noticeOf(e.state)}</p>
                  <p class="freshness-guess">{GUESS_NOTE}</p>
                  <Detail
                    what={`レポート ${e.report}`}
                    basis={e.basis}
                    at={e.reportAt}
                    sourceAt={e.sourceAt}
                    behind={e.behindSeconds}
                  />
                  <Example
                    command={exampleCommand(language, metric, e.report)}
                    owner={`${LANGUAGE_LABEL[language]}の${METRIC_LABEL[metric]}`}
                  />
                  <button
                    type="button"
                    class="snooze-freshness"
                    aria-label={`${LANGUAGE_LABEL[language]}の${METRIC_LABEL[metric]}の知らせを、いまは気にしない`}
                    onClick={() => {
                      onSnooze(hiddenKey(language, metric));
                    }}
                  >
                    いまは気にしない
                  </button>
                </div>
              )),
          )}
        </div>
      ))}
    </section>
  );
}

/** `cdk synth` の例。アプリのフォルダーが直下でないときは、そこへ移る。 */
export function synthExample(dir: string): string {
  return dir === "." ? "cdk synth" : `cd '${dir.replaceAll("'", "'\\''")}' && cdk synth`;
}

/** cdk.out が、古いかもしれないときの知らせ。図は、そのまま出す。 */
export function CdkStaleNotices({
  stale,
  snoozed,
  onSnooze,
}: {
  stale: readonly CdkOutStale[];
  snoozed: ReadonlySet<string>;
  onSnooze: (key: string) => void;
}) {
  const shown = stale.filter((s) => !snoozed.has(cdkSnoozeKey(s.dir)));
  if (shown.length === 0) return null;
  return (
    <section class="iac-cdk-stale" aria-label="cdk.out の鮮度の案内">
      {shown.map((s) => (
        <div class="freshness-notice" key={s.dir} data-dir={s.dir} data-state="stale">
          <p>{CDK_STALE_NOTICE}</p>
          <p class="freshness-guess">{GUESS_NOTE}</p>
          <Detail
            what={`${s.out}(フォルダー ${s.dir})`}
            basis={s.basis}
            at={s.outAt}
            sourceAt={s.sourceAt}
            behind={s.behindSeconds}
          />
          <Example command={synthExample(s.dir)} owner={`フォルダー ${s.dir} の cdk synth`} />
          <button
            type="button"
            class="snooze-freshness"
            aria-label={`フォルダー ${s.dir} の cdk.out の知らせを、いまは気にしない`}
            onClick={() => {
              onSnooze(cdkSnoozeKey(s.dir));
            }}
          >
            いまは気にしない
          </button>
        </div>
      ))}
    </section>
  );
}

export interface SnoozedItem {
  readonly key: string;
  readonly label: string;
}

/** 「いまは気にしない」にした知らせの一覧。「戻す」で、知らせが戻る。 */
export function SnoozedList({
  items,
  onRestore,
}: {
  items: readonly SnoozedItem[];
  onRestore: (key: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div
      class="hidden-metrics snoozed-freshness"
      role="group"
      aria-label="いまは気にしないと選んだ知らせ"
    >
      <p>いまは気にしないと選んだ知らせ</p>
      <ul>
        {items.map((item) => (
          <li key={item.key}>
            {item.label}
            <button
              type="button"
              aria-label={`${item.label}の知らせを戻す`}
              onClick={() => {
                onRestore(item.key);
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

export const snoozedLabel = (language: Language, metric: ReportMetricId): string =>
  `${LANGUAGE_LABEL[language]} の${METRIC_LABEL[metric]}`;
