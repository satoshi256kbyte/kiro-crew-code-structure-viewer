# Sabun-miru

Kiro Crew のための、たくさんの Git リポジトリの、ディレクトリ構成、ブランチの差分、クラス図、品質の指標を、1つの画面で見る Web アプリです。
1つの Docker コンテナで動き、ブラウザで見ます。見るだけで、対象のリポジトリは書き換えません。

いまは土台だけです。機能は、Spec Kit の順番で足します。
最初の見た目の見本(モック)は、リポジトリには入れず、GitHub のアーティファクトにあります
([実行](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/actions/runs/53095499735) の `mock-…`)。
開発する人向けの説明は、CONTRIBUTING.md にあります。

## Kiro Crew で使う(App。Docker なし)

Sabun-miru は、Kiro Crew の App として、手で入れます(公開していないので、App Store にはありません)。
チャットの右パネルの **Sabun-miru** のタブで、そのチャットの作業フォルダー(git worktree のこともある)の、編集中のブランチと基準ブランチの差が見えます。

```bash
pnpm install --frozen-lockfile
pnpm run app:package
kirocrew app install "$PWD/dist-app/sabun-miru"
# Settings → Security → Third-party apps で sabun-miru を信頼してから
kirocrew app enable sabun-miru
```

更新(`kirocrew app update sabun-miru --source …`)、外し方、開いてよいフォルダーの決め方は、
[docs/Kiro-Crewへの登録.md](docs/Kiro-Crewへの登録.md) にあります。

## 構成図(IaC)を見るときの注意

赤くなっていなくても、安全とは限りません。

構成図は、`.tf`、CloudFormation のテンプレート、CDK が作った `cdk.out` のファイルの文字を読んで作ります。
Terraform も `cdk synth` も、対象のリポジトリのコマンドは、どれも動かしません(ボタンもありません)。`cdk.out` がないときは、案内の例を見て、お使いの環境のやり方で、自分で `cdk synth` を実行してください。そのため、次のものは、全部は読み切れません。

- 変数、`for_each`、`count`、CloudFormation の `Parameters` の実際の値、`Conditions`、`Transform`
- モジュール、入れ子のスタックの中身
- IAM の `Condition` と `Deny`

読み切れないものがあるときは、画面に、その旨が出ます。マージの前の確認には、Terraform の `plan` と、セキュリティの検査も使ってください。

## 起動(Docker。単体の画面)

```bash
docker build -t kiro-crew-code-structure-viewer .
docker run -d --name kiro-crew-code-structure-viewer \
  -p 127.0.0.1:8080:8080 \
  -v /path/to/repos:/repos:ro \
  kiro-crew-code-structure-viewer
```

ブラウザで `http://127.0.0.1:8080/` を開きます。

- 対象のフォルダーは、読み取り専用(`:ro`)で渡します。
- `-p 127.0.0.1:8080:8080` のように、ホストの 127.0.0.1 だけに公開します。画面にログインはないためです。
- 作業ツリー(git worktree)を見るときは、作業ツリーと、元のリポジトリの両方を含むフォルダーを、**ホストと同じパス**で渡します。
  作業ツリーの `.git` は、元のリポジトリの絶対パスを指すためです。渡していないときは、画面が、見えないことと直し方を出します。

  ```bash
  docker run -d --name kiro-crew-code-structure-viewer \
    -p 127.0.0.1:8080:8080 \
    -v /home/u/work:/home/u/work:ro \
    -e TARGET_REPO=/home/u/work/my-worktree \
    kiro-crew-code-structure-viewer
  ```
