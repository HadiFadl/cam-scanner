import { test, expect } from "@playwright/test";
test("static hash routes and preferences", async ({ page }) => {
  await page.goto("./#/settings");
  await page.getByLabel("Dark mode").check();
  await page.getByRole("combobox").selectOption("ar");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByLabel("Dark mode")).toBeChecked();
  await page.getByText("المكتبة").click();
  await expect(page.getByRole("heading", { name: "المكتبة" })).toBeVisible();
});
