// foundation/open-the-shell: 画面の枠が開き、/healthz が答える。
import { expect, test } from "@playwright/test";

test("foundation/open-the-shell", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "repo-structure-viewer" })).toBeVisible();
  const res = await request.get("/healthz");
  expect(await res.json()).toEqual({ status: "ok" });
});
