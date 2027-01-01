// 画面の HTML 1 枚を作る。スクリプトと CSS を埋め込み、外部の読み込みは持たない。
// 枠(ホスト)が、CSP を重ねるが、こちらでも、外への通信と読み込みを止めておく。
const CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:";

/** `<script>` と `<style>` の中に埋めても、タグが閉じないように、終わりの印を崩す。 */
const inline = (code: string, tag: "script" | "style"): string =>
  code.replaceAll(new RegExp(`</${tag}`, "gi"), `<\\/${tag}`).replaceAll("<!--", "<\\!--");

export function buildEmbedHtml(assets: {
  readonly script: string;
  readonly style: string;
}): string {
  return [
    "<!doctype html>",
    '<html lang="ja">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<meta http-equiv="Content-Security-Policy" content="${CSP}">`,
    "<title>Sabun-miru</title>",
    `<style>${inline(assets.style, "style")}</style>`,
    "</head>",
    "<body>",
    '<div id="app"></div>',
    "<script>window.__SABUN_MIRU_EMBED__=true;</script>",
    `<script>${inline(assets.script, "script")}</script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}
