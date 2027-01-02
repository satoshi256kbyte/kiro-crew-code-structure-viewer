import { defineConfig } from "vitest/config";

// カバレッジのしきい値は docs/品質.md の表のとおり。下回ると終了コード1で終わる。
export default defineConfig({
  test: {
    include: ["test/unit/**/*.test.ts", "test/property/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: [
        "src/core/**",
        "src/adapters/**",
        "src/server/**/*.ts",
        "src/mcp/**/*.ts",
        "src/app/**/*.ts",
      ],
      // 起動の入口(index.ts)は、実際の listen、標準入出力、信号だけを結ぶ。論理は main.ts にあり、そちらを試す
      exclude: [
        "src/server/index.ts",
        "src/mcp/index.ts",
        "src/mcp/assets.d.ts",
        "src/app/index.ts",
      ],
      reporter: ["text", "json-summary"],
      thresholds: {
        "src/core/**": { lines: 95, branches: 90 },
        "src/adapters/**": { lines: 85, branches: 80 },
        "src/server/**": { lines: 85, branches: 80 },
        "src/mcp/**": { lines: 95, branches: 90 },
        "src/app/**": { lines: 95, branches: 90 },
      },
    },
  },
});
