# Research: 指標の残り

## jscpd のレポート

- 決めたこと: `statistics.formats.<言語>.sources.<ファイル>.percentage` を、ファイルごとの値として読む。`duplicates` は使わない。
- 理由: ファイルごとの割合が統計にあり、重なりの一覧から計算し直すと、2 か所に同じ決まりができる。jscpd は言語に依らないので、同じレポートを Python と TypeScript で使う。
- 退けたもの: PMD CPD(出力が XML で、Java が要る。読み取りが増える)、`duplicates` からの再計算。

## リントのレポート

- 決めたこと: ruff の JSON(配列。`filename`)と、ESLint の JSON(配列。`filePath`、`messages`)。数えるのは、指摘の数。
- ruff は、指摘のあるファイルだけを出すので、読めたレポートに行のないファイルは 0。ESLint は、調べたファイルの `messages` が空でも行を出すので、行がないのは不明。
- 退けたもの: pylint、flake8 の JSON(読み取りを増やさない。要望が出たら、読み取りを 1 つ足すだけ)。

## TODO の数え方

- 決めたこと: `/todo|fixme|hack|xxx/gi` の、出てきた数(重ならない)。注意キーワードと同じく、単語の境を見ない。
- 理由: 依頼が、文字どおり、大文字小文字を区別しない。入れ子の繰り返しがなく、文字の長さに比例する。
- 誤検出: `hacker`、`shack`。`XXXX` は 1 つに数える。

## 読み方

- `GitPort.readBranchFile`、`readBaseFile` だけを使う。新しい口は足さない。
