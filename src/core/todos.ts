// やり残しの印(TODO、FIXME、HACK、XXX)の数え方。文字を数えるだけで、ファイルの読み書きも、外部コマンドもない(constitution I)。
// 注意キーワードと同じく、大文字と小文字を区別せず、単語の境は見ない(docs/機能-指標の残り.md)。

/** 1 ファイルの文字数の上限。超えたら、数えない。 */
export const MAX_TODO_SOURCE = 1_000_000;

// 入れ子の繰り返しを使わない(長い入力でも、文字の長さに比例する)
const MARKS = /todo|fixme|hack|xxx/gi;

/** 印の、出てきた数の合計(重ならない)。 */
export function countTodos(text: string): number {
  return text.match(MARKS)?.length ?? 0;
}

/** ファイルの文字から、数を返す。文字がない、大きすぎる、文字でない(`NUL` を含む)ときは null。 */
export function readTodoCount(text: string | null): number | null {
  if (text === null || text.length > MAX_TODO_SOURCE || text.includes("\0")) return null;
  return countTodos(text);
}
