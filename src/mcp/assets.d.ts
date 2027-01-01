// 束にするときに、中身として埋め込むファイル(esbuild の loader。scripts/build-mcp.mjs)。
declare module "*.wasm" {
  const bytes: Uint8Array;
  export default bytes;
}
declare module "*.txt" {
  const text: string;
  export default text;
}
