// 注意キーワードの、分類の名前と、説明の文。docs/機能-注意キーワード.md の「説明」のとおり。
// 危険度の順位は、src/core/keyword-catalog.ts の分類の並び。
import { CATEGORIES, type CategoryId } from "../core/keyword-catalog";

export const CATEGORY_LABEL: Readonly<Record<CategoryId, string>> = {
  "dynamic-exec": "動的な実行",
  "os-command": "OSコマンド",
  deserialization: "逆シリアライズ",
  sql: "クエリ(SQL)",
  secret: "秘密情報らしき文字列",
  crypto: "暗号・乱数",
  network: "外部への通信",
  file: "ファイルアクセス",
  db: "DB接続",
  concurrency: "並行処理",
  exception: "例外処理",
  cache: "キャッシュ",
};

const CATEGORY_EXPLAIN: Readonly<Record<CategoryId, string>> = {
  "dynamic-exec":
    "文字をそのままプログラムとして実行する書き方です。外から来た文字が混ざると、意図しない処理を実行されるおそれがあり、何が動くかも読み取りにくくなります。",
  "os-command":
    "プログラムの中から、OS のコマンドを呼ぶ書き方です。引数に外から来た文字が混ざると、別のコマンドを実行されるおそれがあります。動く環境によって、結果も変わります。",
  deserialization:
    "保存したデータを、プログラムの中のオブジェクトに戻す書き方です。信頼できないデータを戻すと、細工されたデータで、コードを実行されるおそれがあります。",
  sql: "データベースへの問い合わせの文です。文字をつなげて作ると、外から来た文字で、問い合わせの意味を変えられる(SQL インジェクション)おそれがあります。",
  secret:
    "パスワードや鍵のように見える文字列が、コードに直接書かれています。リポジトリに残ると、履歴から漏れるおそれがあります。",
  crypto:
    "暗号や乱数の使い方です。古い方式、予測できる乱数、通信の検証を切る設定は、守るべきものを守れなくなります。",
  network:
    "外のサーバーと通信する書き方です。相手が遅い、落ちている、想定外の返事をするときの扱いが、不具合や停止の元になります。",
  file: "ファイルを読み書きし、消す書き方です。パスに外から来た文字が混ざると、意図しないファイルに触れます。書き込みの失敗や、同時のアクセスも、不具合の元になります。",
  db: "データベースにつなぐ書き方です。つなぎっぱなし、つなぎすぎ、失敗したときの扱いの漏れが、性能の低下や停止の元になります。",
  concurrency:
    "同時に複数の処理を動かす書き方です。順番に依存した不具合は、再現しにくく、見つけにくくなります。",
  exception:
    "エラーを受け止める書き方です。広く受け止めたり、何もせずに握りつぶしたりすると、本当の原因が隠れます。",
  cache:
    "結果を覚えて使い回す書き方です。古い値が残る、メモリが増え続けるなどの、見つけにくい不具合の元になります。",
};

const NOTE = "目印の文字を探しているだけなので、コメントや文字列の中の当たりも数えます。";

const isCategory = (id: string): id is CategoryId => (CATEGORIES as readonly string[]).includes(id);

/** 分類の名前。一覧にない分類は、そのままの文字。 */
export const categoryLabel = (id: string): string => (isCategory(id) ? CATEGORY_LABEL[id] : id);

/** バッジの説明: 分類の名前、危険度の順位、危険な理由、断り。 */
export function explainKeyword(id: string): string {
  if (!isCategory(id)) return NOTE;
  const rank = CATEGORIES.indexOf(id) + 1;
  return `${CATEGORY_LABEL[id]}(危険度 ${String(rank)}/${String(CATEGORIES.length)}): ${CATEGORY_EXPLAIN[id]}${NOTE}`;
}
