# Kiro Crew Code Structure Viewer

Kiro Crew のための、たくさんの Git リポジトリの、ディレクトリ構成、ブランチの差分、クラス図、品質の指標を、1つの画面で見る Web アプリです。
1つの Docker コンテナで動き、ブラウザで見ます。見るだけで、対象のリポジトリは書き換えません。

いまは土台だけです。機能は、Spec Kit の順番で足します。
最初の見た目の見本(モック)は、リポジトリには入れず、GitHub のアーティファクトにあります
([実行](https://github.com/satoshi256kbyte/kiro-crew-code-structure-viewer/actions/runs/53095499735) の `mock-…`)。
開発する人向けの説明は、CONTRIBUTING.md にあります。

## 起動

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
