# Data Model: Kiro Crew への組み込み

保存するデータは、ない(constitution VI)。型は、`src/core/repo-layout.ts`、`src/core/worktrees.ts` に置く。

## 開く場所(`RepoLocation`)

| フィールド | 意味 |
| --- | --- |
| `root` | 開くフォルダーの実パス(`.git` のあるフォルダー) |
| `name` | 元のリポジトリのフォルダー名 |
| `kind` | `plain`(`.git` がフォルダー)、`worktree`(`.git` がファイル) |
| `gitDir` | この作業ツリーの git のフォルダー(`plain` は `root/.git`) |
| `commonDir` | 元の `.git`(`plain` は `gitDir` と同じ) |
| `head` | `{ ref: string または null, sha: string または null }`。`ref` があれば、ブランチ。なければ切り離しで `sha` |

## 問題(`Problem`)

`not-found`、`not-a-repo`、`not-allowed`、`pointer-not-visible`、`pointer-invalid`。docs/API.md の `problem` と同じ値。

## 一覧(`WorktreeGroup`)

`{ name, worktrees: [{ id, name, main, ref, detached, selectable }] }`。docs/API.md のとおり。

## ファイル(読むだけ)

| パス | 読み方 |
| --- | --- |
| `<root>/.git` | フォルダーか、`gitdir: <パス>` のファイル(4 KB まで) |
| `<gitDir>/HEAD`、`<gitDir>/commondir`、`<gitDir>/gitdir` | 1 行の文字(4 KB まで) |
| `<commonDir>/HEAD`、`<commonDir>/worktrees/*/{HEAD,gitdir}` | 同じ(一覧用。100 件まで) |

## 状態の遷移(画面)

`開いている` → (一覧から作業ツリーを選ぶ) → `別の作業ツリーを開いている`。選ぶと、ブランチの選び、開いているファイルは、初期に戻る。
