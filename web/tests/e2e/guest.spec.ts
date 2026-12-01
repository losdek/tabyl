import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test.describe("error pages without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("missing pages, listings, sellers and categories return 404 and link back to search", async ({ page }) => {
    for (const route of ["/missing-tabyl-page", "/ad/nonexistent", "/u/nonexistent", "/c/nonexistent"]) {
      expect((await page.goto(route))?.status()).toBe(404);
      await expect(page).toHaveURL(route);
      await expect(page.getByRole("heading", { name: "Страница не найдена" })).toBeVisible();
      await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
    }
    await page.getByRole("link", { name: "К поиску объявлений" }).click();
    await expect(page).toHaveURL(/\/search$/);
  });
});

test("guest favourites live in a cookie and move into the account on registration", async ({ page, browser }) => {
  // a seller posts something to favourite
  const s = await browser.newContext();
  const sp = await s.newPage();
  await signIn(sp, "+996700200300", "/post");
  await sp.getByLabel("Категория").selectOption("home");
  await sp.getByLabel("Название").fill("Кресло-качалка из ротанга");
  await sp.getByLabel("Что").selectOption("Мебель");
  await sp.getByLabel("Сумма").fill("9500");
  await sp.getByRole("button", { name: "Опубликовать" }).click();
  await sp.waitForURL(/\/ad\//);
  const adUrl = new URL(sp.url()).pathname;
  await s.close();

  // a guest saves it without signing in
  await page.goto(adUrl);
  await page.getByRole("button", { name: "В избранное" }).first().click();
  await expect(page.getByRole("button", { name: "Убрать из избранного" }).first()).toBeVisible();
  await expect.poll(async () => (await page.context().cookies()).some((c) => c.name === "tabyl_fav")).toBe(true);
  await page.goto("/favorites");
  await expect(page.getByText("Сохранено в этом браузере")).toBeVisible();
  await expect(page.getByRole("link", { name: /Кресло-качалка/ })).toBeVisible();

  // registers with a name; the favourite follows
  await page.goto("/login?next=/favorites&mode=register");
  await expect(page.getByRole("tab", { name: "Регистрация" })).toHaveAttribute("aria-selected", "true");
  await page.getByLabel("Имя").fill("Бактыгуль");
  await page.getByLabel("Номер телефона").fill("555 777 888");
  await page.getByRole("button", { name: "Получить код" }).click();
  await expect(page.getByText("Нужно согласие с правилами")).toBeVisible();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Получить код" }).click();
  const { code } = await (await page.request.get("/api/dev/last-code?phone=555777888")).json();
  await page.getByLabel("Код из СМС").fill(code);
  await page.getByRole("button", { name: "Создать аккаунт" }).click();
  await page.waitForURL(/\/favorites$/);
  await expect(page.getByText("Сохранено в этом браузере")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Кресло-качалка/ })).toBeVisible();
  await page.goto("/profile");
  await expect(page.getByRole("heading", { name: "Бактыгуль" })).toBeVisible();
});

test("login page: back button and Google without keys", async ({ page }) => {
  await page.goto("/rules");
  await page.goto("/login");
  await page.getByRole("button", { name: "Назад" }).click();
  await expect(page).toHaveURL(/\/rules$/);
  await page.goto("/login");
  await expect(page.getByRole("link", { name: /Google/ })).toHaveCount(0);
  await page.getByRole("tab", { name: "Регистрация" }).click();
  await expect(page.getByRole("link", { name: /Google/ })).toHaveCount(0);
  await page.goto("/auth/google");
  await expect(page.getByText("Вход через Google пока не работает")).toBeVisible();
});

test("search suggests as you type and updates results in place", async ({ page }) => {
  await page.goto("/search?city=all");
  const box = page.getByRole("combobox", { name: "Поиск по объявлениям" });
  await box.fill("крес");
  await expect(page.getByRole("option", { name: /Кресло-качалка из ротанга/ })).toBeVisible();
  await expect(page).toHaveURL(/q=%D0%BA%D1%80%D0%B5%D1%81|q=крес/);
});

test("home category shelves scroll within the phone viewport", async ({ page }) => {
  await signIn(page, "+996700200301", "/profile");
  for (const title of ["Торшер с абажуром", "Кухонный стеллаж", "Письменный стол"]) {
    const response = await page.request.post("/api/v1/ads", {
      data: { category: "home", title, price: 2500, currency: "KGS", city: "osh", attrs: { type: "Мебель" } },
    });
    expect(response.status()).toBe(201);
  }
  await page.goto("/?city=osh");
  const shelf = page.locator("main section").filter({ has: page.getByRole("heading", { name: /^Дом и сад/ }) });
  await expect(shelf.getByRole("link", { name: /Торшер с абажуром/ })).toBeAttached();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()?.width);
  const carousel = shelf.locator(".overflow-x-auto");
  expect(await carousel.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeGreaterThan(0);
});
