# Data Model: 変更ツリー

保存するデータは、ない。すべて、そのつど git から読む。

## 型

| 名前 | 項目 |
| --- | --- |
| `ChangeStatus` | `"added"` \| `"modified"` \| `"deleted"` |
| `RawChange` | `path`、`status`、`additions: number \| null`、`deletions: number \| null`(文字でないと `null`) |
| `LineCounts` | `additions`、`deletions` |
| `FileNode` | `kind: "file"`、`name`、`path`、`status`、`lines: LineCounts \| null`、`reason: "binary" \| "sensitive" \| null` |
| `DirNode` | `kind: "dir"`、`name`、`path`、`lines: LineCounts`、`children: TreeNode[]` |
| `ChangeTree` | `totals: { files, additions, deletions }`、`nodes: TreeNode[]` |

## 決まり

- `lines` が `null` のファイルは、合計に入らない。`reason` で、理由を示す。
- 秘密のファイルは、git の行数があっても `lines: null`、`reason: "sensitive"` にする(`binary` より優先)。
- `DirNode.lines` は、子の `lines` の合計(`null` は 0 として足す)。
- `totals.files` は、ファイルの数(`null` の行数のファイルも数える)。
- 並び: 同じ階層で、ディレクトリが先、次にファイル。それぞれ、名前の UTF-16 の順。
- 秘密のファイルの名前(末尾の名前で判定): `.env`、`.env.*`、`.netrc`、`.npmrc`、`.pgpass`、`credentials`、`credentials.json`、
  `*.pem`、`*.key`、`*.p12`、`*.pfx`、`*.jks`、`*.keystore`、`id_rsa*`、`id_dsa*`、`id_ecdsa*`、`id_ed25519*`
