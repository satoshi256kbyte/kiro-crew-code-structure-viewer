// 画面の読み込みが、すべて終わるまで待つ。
// 指標、注意キーワード、クラス図は、別々に読み込まれ、終わるたびに、下の部品の位置が動く。
// 待たずにマウスを載せると、載せた後に部品が動いて、マウスが外れ、説明が消える(CI で、たまに落ちた原因)。
import { expect, type Page } from "@playwright/test";

export const settled = async (page: Page): Promise<void> => {
  await expect(page.getByText("読み込み中")).toHaveCount(0);
  // 注意キーワードは、読み込み中は何も出さない。終わると、まとめか、失敗の知らせが出る
  await expect(
    page
      .getByRole("region", { name: "注意キーワード" })
      .or(page.getByRole("alert").filter({ hasText: "注意キーワードを読み込めませんでした" })),
  ).toBeVisible();
};
