import { describe, expect, it } from "vitest";
import { buildEmbedHtml } from "../../src/mcp/embed-html";

describe("buildEmbedHtml", () => {
  it("スクリプトと CSS を埋め込み、外部の読み込みを持たない", () => {
    const html = buildEmbedHtml({ script: "window.x=1;", style: "body{margin:0}" });
    expect(html).toContain("<script>window.x=1;</script>");
    expect(html).toContain("<style>body{margin:0}</style>");
    expect(html).toContain("window.__SABUN_MIRU_EMBED__=true");
    expect(html).toContain("default-src 'none'");
    expect(html).not.toMatch(/<script[^>]+src=|<link|<iframe/i);
    expect(html.startsWith("<!doctype html>")).toBe(true);
  });
  it("埋め込む文字の中の終わりのタグで、タグが閉じない", () => {
    const html = buildEmbedHtml({
      script: 'var s="</script><b>"; var c="<!-- x";',
      style: "a::after{content:'</STYLE>'}",
    });
    expect(html.match(/<\/script>/gi)).toHaveLength(2);
    expect(html.match(/<\/style>/gi)).toHaveLength(1);
    expect(html).toContain("<\\/script><b>");
    expect(html).toContain("<\\!-- x");
    expect(html).toContain("<\\/style>");
  });
});
