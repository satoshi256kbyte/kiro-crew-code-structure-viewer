# Quickstart

```bash
corepack pnpm install
corepack pnpm run build
# 単体の画面。対象は、CloudFormation のテンプレートや cdk.out のあるリポジトリ
TARGET_REPO=/path/to/repo node dist/server.mjs
```

ブラウザで、ブランチを選び、「構成図」のタブを開く。形式が 2 つ以上あるときは、切り替えが出る。
`cdk.out` がないときは、案内のコマンドを、自分で実行する(`cdk synth`)。Sabun-miru は、動かさない。
