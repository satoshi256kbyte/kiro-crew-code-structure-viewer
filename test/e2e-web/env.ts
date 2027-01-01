// E2E の待ち受け番号。同じマシンで複数の作業ツリーの E2E を同時に動かすときは、起点をずらす。
export const APP_PORT = Number(process.env["RSV_E2E_PORT_BASE"] ?? "18080");
