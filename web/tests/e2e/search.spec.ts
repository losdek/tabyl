import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/suggest?*", (route) =>
    route.fulfill({ json: { categories: [], titles: ["Красное кресло"] } }),
  );
  await page.goto("/");
});

test("Enter submits the typed query after dismissing a highlighted suggestion", async ({ page }) => {
  const box = page.getByRole("combobox", { name: "Поиск по объявлениям" });
  await box.fill("кресло");
  await expect(page.getByRole("option", { name: "Красное кресло" })).toBeVisible();
  await box.press("ArrowDown");
  await expect(page.getByRole("option", { selected: true })).toBeVisible();
  await box.press("Escape");
  await expect(box).toHaveAttribute("aria-expanded", "false");
  await expect(box).not.toHaveAttribute("aria-activedescendant", /.+/);
  await box.press("Enter");
  await expect(page).toHaveURL((url) => url.pathname === "/search" && url.searchParams.get("q") === "кресло");
});

test("clearing the query immediately removes old suggestions", async ({ page }) => {
  const box = page.getByRole("combobox", { name: "Поиск по объявлениям" });
  await box.fill("кресло");
  await expect(page.getByRole("option", { name: "Красное кресло" })).toBeVisible();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await box.fill("");
  await expect(box).toHaveAttribute("aria-expanded", "false");
});

test("tapping a suggestion submits its full title", async ({ page }) => {
  const box = page.getByRole("combobox", { name: "Поиск по объявлениям" });
  await box.fill("кресло");
  await page.getByRole("option", { name: "Красное кресло" }).tap();
  await expect(page).toHaveURL((url) => url.pathname === "/search" && url.searchParams.get("q") === "Красное кресло");
});
