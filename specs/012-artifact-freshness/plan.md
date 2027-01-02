# Implementation Plan: 成果物の鮮度の案内

**Branch**: `feat/012-artifact-freshness` | **Date**: 2027-01-02 | **Spec**: [spec.md](spec.md)

**Input**: [spec.md](spec.md)、[docs/機能-成果物の鮮度の案内.md](../../docs/機能-成果物の鮮度の案内.md)、[docs/成果物の鮮度の判定.md](../../docs/成果物の鮮度の判定.md)

## Summary

純粋な決め方(`src/core/freshness.ts`、`cdk-freshness.ts`)を足し、指標のサービスと構成図のサービスから呼ぶ。時刻は、2 つの口から読む
(作業中のフォルダーの更新時刻、コミットの時刻)。画面は、知らせの部品と、「いまは気にしない」の保存を足す。何も動かさない。

## Technical Context

| 項目 | 内容 |
| --- | --- |
| 言語、ランタイム | TypeScript、Node.js 26 |
| 依存(新規) | なし |
| 保存 | ブラウザの `localStorage` だけ(constitution VI) |
| 性能 | 100 ファイルで 3 秒以内 |

## 案の比較

| 案 | 判断 |
| --- | --- |
| 作業中のフォルダーでも、コミットの時刻で比べる | リベースで誤報。退ける |
| 変えたファイルごとに `git log` | 遅い。最大だけ要るので、`git log -1 -- <パス…>` の 1 回 |
| 実行のボタン | constitution VII。作らない |

## Constitution Check

| 原則 | 結果 |
| --- | --- |
| I 読み取り専用 | `git log` と `stat` だけ。`check:read-only` が通る |
| II | 読むパスは、git が返したものと、決まったレポートのパス。リンクで外へ出るものは入れない |
| III | 案内は文章と例だけ |
| VII 動かさない | 実行のボタンなし。例であることを書く |

## Design Feedback

| Target | Section | Change | Design PR | Status |
| --- | --- | --- | --- | --- |
| `docs/API.md` | `GET /api/metrics`、`GET /api/iac-diagram` | `freshness`、`notes.cdkOutStale` | [#28](https://github.com/satoshi256kbyte/sabun-miru/pull/28) | Open |
| `docs/成果物の鮮度の判定.md`(新規) | 全体 | 決め方、口、性能 | [#28](https://github.com/satoshi256kbyte/sabun-miru/pull/28) | Open |
| `docs/設定.md` | ブラウザに覚えるもの | `rsv.snoozed-freshness:<対象>` | [#28](https://github.com/satoshi256kbyte/sabun-miru/pull/28) | Open |
| 製品の記述 | `docs/機能-成果物の鮮度の案内.md`(新規)と、3 文書の案内 | 人の承認が要る | [#28](https://github.com/satoshi256kbyte/sabun-miru/pull/28) | 承認待ち |
| constitution | VII | 動かさない | [#27](https://github.com/satoshi256kbyte/sabun-miru/pull/27) | Open |

## Project Structure

```text
src/core/{freshness,cdk-freshness,metrics-service,iac-diagram-service,metric-preferences,metric-catalog,ports}.ts
src/adapters/{git,work-tree}.ts            # lastCommitTime、workFileTimes
src/server/app.ts、src/{server,app,mcp}/main.ts
src/web/{FreshnessNotice,Command,freshness-text,use-snoozed,MetricsPanel,MetricBadges,IacDiagram,ChangeTree,DiagramTabs}.tsx
test/{unit,property}/freshness*.test.ts、test/fixtures/freshness.ts、test/e2e-web/成果物の鮮度の案内/
```
