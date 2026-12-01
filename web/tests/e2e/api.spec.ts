import { expect, test, type APIRequestContext } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { responseSchemas } from "../../src/server/api-contract";
import { photo, signIn } from "./helpers";

/** The mobile app's path through /api/v1 with bearer tokens (no cookies). */
async function login(request: APIRequestContext, phone: string) {
  expect((await request.post("/api/v1/auth/code", { data: { phone } })).ok()).toBe(true);
  const { code } = await (await request.get(`/api/dev/last-code?phone=${encodeURIComponent(phone)}`)).json();
  const r = await request.post("/api/v1/auth/verify", { data: { phone, code } });
  expect(r.ok()).toBe(true);
  const j = responseSchemas.Session.parse(await r.json());
  return { Authorization: `Bearer ${j.token}` };
}

test("app API: sign in, post, browse, chat, promote", async ({ playwright, baseURL }) => {
  const api = await playwright.request.newContext({ baseURL }); // no cookies, like the app
  const seller = await login(api, "+996770111222");
  const buyer = await login(api, "+996770333444");

  const meta = responseSchemas.Meta.parse(await (await api.get("/api/v1/meta")).json());
  expect(meta.categories.length).toBe(10);

  const up = await api.post("/api/upload", { headers: seller, multipart: { file: { name: "bike.webp", mimeType: "image/webp", buffer: await readFile(photo("bike")) } } });
  expect(up.ok()).toBe(true);
  const { id: photoId } = responseSchemas.Photo.parse(await up.json());

  const bad = await api.post("/api/v1/ads", { headers: seller, data: { category: "hobby", title: "x", price: 1, currency: "KGS", city: "bishkek", attrs: {} } });
  expect(bad.status()).toBe(422);
  expect(responseSchemas.ErrorResponse.parse(await bad.json()).fields?.title).toBe("Минимум 3 символа");

  const created = await api.post("/api/v1/ads", {
    headers: seller,
    data: { category: "hobby", title: "Велосипед Cube Stereo", price: 115000, currency: "KGS", condition: "used", city: "karakol", attrs: { type: "Велосипеды" }, photoIds: [photoId] },
  });
  expect(created.status()).toBe(201);
  const { id } = responseSchemas.CreatedAd.parse(await created.json());

  const list = responseSchemas.AdsPage.parse(await (await api.get("/api/v1/ads?city=all&q=велосипед", { headers: buyer })).json());
  expect(list.items.map((a) => a.id)).toContain(id);
  const detail = responseSchemas.AdDetail.parse(await (await api.get(`/api/v1/ads/${id}`, { headers: buyer })).json());
  expect(detail.photos).toHaveLength(1);
  expect(detail.seller.hasPhone).toBe(true);
  expect((await (await api.post(`/api/v1/ads/${id}/phone`, { headers: buyer })).json()).phone).toBe("+996770111222");
  expect((await (await api.post(`/api/v1/ads/${id}/favorite`, { headers: buyer })).json()).on).toBe(true);

  const { conversationId } = responseSchemas.Conversation.parse(await (await api.post(`/api/v1/ads/${id}/chat`, { headers: buyer })).json());
  const messages = `/api/v1/chats/${conversationId}/messages`;
  const invalidMessage = await api.post(messages, { headers: buyer, data: { kind: "text" } });
  expect(invalidMessage.status()).toBe(422);
  responseSchemas.ErrorResponse.parse(await invalidMessage.json());
  const sent = await api.post(messages, { headers: buyer, data: { kind: "text", body: "Здравствуйте!" } });
  expect(sent.status()).toBe(201);
  responseSchemas.Message.parse(await sent.json());
  const inbox = responseSchemas.Inbox.parse(await (await api.get("/api/v1/chats", { headers: seller })).json());
  expect(inbox.items[0]).toMatchObject({ id: conversationId, unread: 1, role: "seller" });
  const t = responseSchemas.Thread.parse(await (await api.get(`/api/v1/chats/${conversationId}`, { headers: seller })).json());
  expect(t.messages[0].body).toBe("Здравствуйте!");
  expect((await (await api.get("/api/v1/me", { headers: seller })).json()).unread).toBe(0);

  expect((await api.get("/api/v1/me")).status()).toBe(401);

  const promo = responseSchemas.Promotion.parse(await (await api.post(`/api/v1/ads/${id}/promote`, { headers: seller, data: { tier: "top3" } })).json());
  expect(promo.provider).toBe("stub");
  const paid = responseSchemas.OrderStatus.parse(await (await api.post(`/api/v1/orders/${promo.orderId}/test-pay`, { headers: seller, data: { ok: true } })).json());
  expect(paid.status).toBe("paid");
  await api.dispose();
});

test("the public OpenAPI document exposes authenticated and anonymous operations", async ({ request }) => {
  const published = await request.get("/api/v1/openapi.json");
  expect(published.ok()).toBe(true);
  const spec = await published.json();
  expect(spec.openapi).toBe("3.1.2");
  expect(spec.paths["/api/v1/ads"].post).toMatchObject({
    operationId: "createAd",
    security: [{ bearerAuth: [] }, { sessionCookie: [] }],
    requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/AdInput" } } } },
    responses: { 201: { content: { "application/json": { schema: { $ref: "#/components/schemas/CreatedAd" } } } } },
  });
  expect(spec.paths["/api/v1/ads"].get.security).toContainEqual({});
  expect(spec.paths["/api/v1/chats/{id}/messages"].post.parameters).toContainEqual({
    in: "path", name: "id", required: true, schema: { type: "string" },
  });
  expect(spec.components.schemas.AdInput.required).toContain("title");
  expect(spec.components.schemas.AdInput.required).not.toContain("description");
  expect(spec.components.schemas.AdInput.properties.price.anyOf).toContainEqual({
    type: "integer", format: "int64", minimum: 0, maximum: 10_000_000_000,
  });
  expect(spec.components.schemas.AdDetail.properties.ad.$ref).toBe("#/components/schemas/Ad");
  expect(spec.paths["/api/upload"].post.requestBody.content["multipart/form-data"]).toBeDefined();
  expect(spec.paths["/api/chat/{id}/stream"].get.responses["200"].content["text/event-stream"]).toBeDefined();
  expect(spec.paths["/api/dev/last-code"]).toBeUndefined();
  expect(spec.paths["/api/v1/reviews/{id}/reply"].post.operationId).toBe("replyToReview");
});

test("reviews require a two-way chat and only the seller can reply once", async ({ request }) => {
  const seller = await login(request, "+996770666782");
  const buyer = await login(request, "+996770666783");
  const post = await request.post("/api/v1/ads", {
    headers: seller,
    data: { category: "home", title: "Столик из дуба", price: 500, currency: "KGS", city: "bishkek", attrs: { type: "Мебель" } },
  });
  const { id } = responseSchemas.CreatedAd.parse(await post.json());
  const listing = responseSchemas.AdDetail.parse(await (await request.get(`/api/v1/ads/${id}`)).json());
  const sellerPage = `/api/v1/users/${listing.seller.id}`;
  const chat = await request.post(`/api/v1/ads/${id}/chat`, { headers: buyer });
  const { conversationId } = responseSchemas.Conversation.parse(await chat.json());
  const messages = `/api/v1/chats/${conversationId}/messages`;
  const review = { rating: 5, text: "Всё отлично" };
  expect((await request.post(messages, { headers: buyer, data: { kind: "text", body: "Можно посмотреть?" } })).status()).toBe(201);
  expect((await request.post(`${sellerPage}/reviews`, { headers: buyer, data: review })).status()).toBe(422);
  expect((await request.post(messages, { headers: seller, data: { kind: "text", body: "Да, сегодня вечером" } })).status()).toBe(201);
  const attempts = await Promise.all([1, 2].map(() => request.post(`${sellerPage}/reviews`, { headers: buyer, data: review })));
  expect(attempts.map((response) => response.status()).sort()).toEqual([201, 422]);
  const profile = responseSchemas.SellerPage.parse(await (await request.get(sellerPage)).json());
  expect(profile.rating.count).toBe(1);
  const replyPath = `/api/v1/reviews/${profile.reviews[0].id}/reply`;
  expect((await request.post(replyPath, { headers: buyer, data: { reply: "Чужой ответ" } })).status()).toBe(422);
  const replies = ["Спасибо за отзыв", "Спасибо за покупку"];
  const submitted = await Promise.all(replies.map((reply) => request.post(replyPath, { headers: seller, data: { reply } })));
  expect(submitted.map((response) => response.status()).sort()).toEqual([200, 422]);
  const latest = responseSchemas.SellerPage.parse(await (await request.get(sellerPage)).json());
  expect(latest.reviews[0].reply).toBe(replies[submitted.findIndex((response) => response.ok())]);
});

test("only the recipient can report a chat message and moderators see it once", async ({ page, request }) => {
  const seller = await login(request, "+996770555670");
  const buyerPhone = "+996770555671";
  const buyer = await login(request, buyerPhone);
  const outsider = await login(request, "+996770555672");
  const listing = await request.post("/api/v1/ads", {
    headers: seller,
    data: { category: "home", title: "Стул для гостиной", price: 500, currency: "KGS", city: "bishkek", attrs: { type: "Мебель" } },
  });
  const { id } = responseSchemas.CreatedAd.parse(await listing.json());
  const chat = await request.post(`/api/v1/ads/${id}/chat`, { headers: buyer });
  const { conversationId } = responseSchemas.Conversation.parse(await chat.json());
  const messages = `/api/v1/chats/${conversationId}/messages`;
  const body = "Рассылка для проверки жалобы";
  const sent = await request.post(messages, { headers: seller, data: { kind: "text", body } });
  const { id: messageId } = responseSchemas.Message.parse(await sent.json());
  expect((await request.post(messages, { headers: buyer, data: { kind: "text", body: "Сообщение покупателя" } })).status()).toBe(201);

  const data = { targetType: "message", targetId: messageId, reason: "Спам" };
  for (const headers of [undefined, outsider, seller]) {
    expect((await request.post("/api/v1/reports", { headers, data })).status()).toBe(422);
  }
  expect((await request.post("/api/v1/reports", { headers: buyer, data: { ...data, targetId: id } })).status()).toBe(422);

  await signIn(page, buyerPhone, `/chats/${conversationId}`);
  await expect(page.getByText(body, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Пожаловаться на сообщение" }).click();
  const dialog = page.getByRole("dialog", { name: "Жалоба на сообщение" });
  await dialog.getByLabel("Спам").check();
  await dialog.getByRole("button", { name: "Отправить жалобу" }).click();
  await expect(page.getByRole("status")).toHaveText("Спасибо, модератор посмотрит");
  await expect(dialog).toBeHidden();

  await page.context().clearCookies();
  await signIn(page, "+996700999999", "/admin");
  const report = page.getByRole("listitem").filter({ hasText: body });
  await expect(report).toHaveCount(1);
  await expect(report.getByText("Спам", { exact: true })).toBeVisible();
  await report.getByRole("button", { name: "Нарушения нет" }).click();
  await expect(report).toHaveCount(0);

  const retries = await Promise.all([1, 2].map(() => request.post("/api/v1/reports", { headers: buyer, data })));
  expect(retries.every((response) => response.ok())).toBe(true);
  await page.reload();
  await expect(report).toHaveCount(1);
  await report.getByRole("button", { name: "Нарушения нет" }).click();
  await expect(report).toHaveCount(0);
});

test("a signed-in buyer can report a seller directly from the public profile", async ({ page, request }) => {
  const seller = await login(request, "+996770555673");
  const buyerPhone = "+996770555674";
  const buyer = await login(request, buyerPhone);
  const listing = await request.post("/api/v1/ads", {
    headers: seller,
    data: { category: "home", title: "Лампа на прищепке", price: 500, currency: "KGS", city: "bishkek", attrs: { type: "Мебель" } },
  });
  const { id } = responseSchemas.CreatedAd.parse(await listing.json());
  const { seller: { id: sellerId } } = responseSchemas.AdDetail.parse(await (await request.get(`/api/v1/ads/${id}`)).json());
  const profile = `/u/${sellerId}`;
  const note = "Профиль использует чужое имя";
  const data = { targetType: "user", targetId: sellerId, reason: "Другое", note };
  for (const headers of [undefined, seller]) {
    expect((await request.post("/api/v1/reports", { headers, data })).status()).toBe(422);
  }
  expect((await request.post("/api/v1/reports", { headers: buyer, data: { ...data, targetId: id } })).status()).toBe(422);

  await page.goto(profile);
  await page.getByRole("link", { name: "Пожаловаться на профиль" }).click();
  await expect(page).toHaveURL(`/login?next=${encodeURIComponent(profile)}`);
  await signIn(page, buyerPhone, profile);
  await page.getByText("Пожаловаться на профиль", { exact: true }).click();
  await page.getByLabel("Другое").check();
  await page.getByRole("textbox", { name: "Что не так? (необязательно)" }).fill(note);
  await page.getByRole("button", { name: "Отправить", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Спасибо, модератор посмотрит");

  expect((await request.post("/api/v1/reports", { headers: buyer, data: { ...data, reason: "Спам" } })).ok()).toBe(true);
  await page.context().clearCookies();
  await signIn(page, "+996700999999", "/admin");
  const report = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: "Профиль пользователя" }).and(page.locator(`[href="${profile}"]`)) });
  await expect(report).toHaveCount(1);
  await expect(report.getByText(note, { exact: true })).toBeVisible();
  await report.getByRole("button", { name: "Нарушения нет" }).click();
  await expect(report).toHaveCount(0);
});

test("search prioritizes the first photo after listings without photos", async ({ page, request }) => {
  const headers = await login(request, "+996770111227");
  const upload = await request.post("/api/upload", {
    headers,
    multipart: { file: { name: "fridge.webp", mimeType: "image/webp", buffer: await readFile(photo("fridge")) } },
  });
  expect(upload.ok()).toBe(true);
  const { id: photoId } = responseSchemas.Photo.parse(await upload.json());

  for (const [index, label] of ["маленький", "белый", "с фотографией"].entries()) {
    const ad = await request.post("/api/v1/ads", {
      headers,
      data: {
        category: "home", title: `Морозильник ${label}`, price: 1000 + index, currency: "KGS",
        city: "osh", attrs: { type: "Бытовая техника" }, photoIds: index === 2 ? [photoId] : [],
      },
    });
    expect(ad.status()).toBe(201);
  }

  await page.goto(`/search?city=osh&sort=cheap&q=${encodeURIComponent("морозильник")}`);
  const cards = page.locator("main article");
  await expect(cards).toHaveCount(3);
  const firstPhoto = cards.nth(2).locator("img");
  await expect(firstPhoto).toHaveAttribute("loading", "eager");
  await expect(firstPhoto).toHaveAttribute("fetchpriority", "high");
  await expect(page.locator(`link[rel="preload"][as="image"][imagesrcset*="/media/p/${photoId}/"]`)).toBeAttached();
});

test("the listings feed can retry a failed next page and paginate without scripts", async ({ browser, page, request }) => {
  const seller = await login(request, "+996770555666");
  for (let n = 1; n <= 25; n++) {
    const response = await request.post("/api/v1/ads", {
      headers: seller,
      data: {
        category: "home", title: `Пуфик тестовый № ${n}`, price: 500, currency: "KGS",
        city: "bishkek", attrs: { type: "Мебель" },
      },
    });
    expect(response.status()).toBe(201);
  }

  let attempts = 0;
  await page.route("**/api/v1/ads?*cursor=*", (route) => {
    attempts++;
    return attempts === 1 ? route.fulfill({ status: 503 }) : route.continue();
  });
  await page.goto("/search?q=пуфик");
  const ads = page.getByRole("heading", { level: 2, name: /Пуфик тестовый/ });
  await expect(ads).toHaveCount(24);
  await page.getByRole("link", { name: "Показать ещё" }).scrollIntoViewIfNeeded();
  await expect(page.getByRole("status").filter({ hasText: "Не удалось загрузить объявления." })).toBeVisible();
  expect(attempts).toBe(1);
  await page.getByRole("link", { name: "Повторить" }).click();
  await expect(ads).toHaveCount(25);
  expect(attempts).toBe(2);

  const appended = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "Пуфик тестовый № 1", exact: true }),
  });
  await appended.getByRole("button", { name: "В избранное" }).click();
  await expect(appended.getByRole("button", { name: "Убрать из избранного" })).toBeVisible();

  const noScripts = await browser.newContext({ baseURL: page.url(), javaScriptEnabled: false });
  try {
    const results = await noScripts.newPage();
    await results.goto("/search?q=пуфик");
    const listings = results.getByRole("heading", { level: 2, name: /Пуфик тестовый/ });
    await expect(listings).toHaveCount(24);
    await results.getByRole("link", { name: "Показать ещё" }).click();
    await expect(results).toHaveURL(/cursor=/);
    await expect(listings).toHaveText("Пуфик тестовый № 1");
  } finally {
    await noScripts.close();
  }
});

test("the sitemap removes listings when the seller closes them", async ({ request, baseURL }) => {
  const seller = await login(request, "+996770666777");
  const post = await request.post("/api/v1/ads", {
    headers: seller,
    data: { category: "home", title: "Комод из сосны", price: 500, currency: "KGS", city: "bishkek", attrs: { type: "Мебель" } },
  });
  expect(post.status()).toBe(201);
  const { id } = await post.json();
  const listing = `<loc>${baseURL}/ad/${id}</loc>`;

  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.ok()).toBe(true);
  expect(await sitemap.text()).toContain(listing);
  expect(await (await request.get("/robots.txt")).text()).toContain(`Sitemap: ${baseURL}/sitemap.xml`);

  const close = await request.post(`/api/v1/ads/${id}/status`, { headers: seller, data: { status: "closed" } });
  expect(close.ok()).toBe(true);
  expect(await (await request.get("/sitemap.xml")).text()).not.toContain(listing);
});

test("the listing page records a guest view", async ({ request }) => {
  const seller = await login(request, "+996770666778");
  const post = await request.post("/api/v1/ads", {
    headers: seller,
    data: { category: "home", title: "Стол для балкона", price: 500, currency: "KGS", city: "bishkek", attrs: { type: "Мебель" } },
  });
  expect(post.status()).toBe(201);
  const { id } = await post.json();

  expect((await request.get(`/ad/${id}`)).ok()).toBe(true);
  await expect.poll(async () => {
    const detail = await request.get(`/api/v1/ads/${id}`, { headers: seller });
    return (await detail.json()).ad.views;
  }).toBe(1);
});

test("closing a listing hides its phone on the API and on an open web page", async ({ page, request }) => {
  const seller = await login(request, "+996770666779");
  const buyerPhone = "+996770666780";
  const buyer = await login(request, buyerPhone);
  const post = await request.post("/api/v1/ads", {
    headers: seller,
    data: { category: "home", title: "Стул из бука", price: 500, currency: "KGS", city: "bishkek", attrs: { type: "Мебель" } },
  });
  expect(post.status()).toBe(201);
  const { id } = responseSchemas.CreatedAd.parse(await post.json());

  await signIn(page, buyerPhone, `/ad/${id}`);
  const call = page.getByRole("button", { name: "Позвонить" });
  await expect(call).toBeVisible();
  const closed = await request.post(`/api/v1/ads/${id}/status`, { headers: seller, data: { status: "closed" } });
  expect(closed.ok()).toBe(true);

  const phone = await request.post(`/api/v1/ads/${id}/phone`, { headers: buyer });
  expect(phone.status()).toBe(404);
  expect(await phone.json()).toEqual({ error: "Телефон скрыт" });
  await call.click();
  await expect(page.getByRole("heading", { name: "Страница не найдена" })).toBeVisible();

  const hiddenPage = await request.get(`/ad/${id}`);
  expect(hiddenPage.status()).toBe(404);
  const hiddenMarkup = await hiddenPage.text();
  expect(hiddenMarkup).toMatch(/<h1[^>]*>Страница не найдена<\/h1>/);
  expect(hiddenMarkup).not.toContain("Стул из бука");
  const ownerPage = await request.get(`/ad/${id}`, { headers: seller });
  expect(ownerPage.status()).toBe(200);
  expect(await ownerPage.text()).toContain("Снято с публикации");

  const ownerView = await request.get(`/api/v1/ads/${id}`, { headers: seller });
  const listing = responseSchemas.AdDetail.parse(await ownerView.json());
  expect(listing.seller.hasPhone).toBe(false);
  expect(listing.ad.phoneViews).toBe(0);
});

test("a rejected listing stays hidden after editing until a moderator approves it", async ({ page, request }) => {
  const sellerPhone = "+996770666781";
  const seller = await login(request, sellerPhone);
  const title = "Комод на проверке";
  const data = {
    category: "home", title, description: "Реклама казино", price: 500, currency: "KGS", city: "bishkek", attrs: { type: "Мебель" },
  };
  const post = await request.post("/api/v1/ads", { headers: seller, data });
  expect(post.status()).toBe(201);
  const { id, status } = responseSchemas.CreatedAd.parse(await post.json());
  expect(status).toBe("pending");

  await signIn(page, "+996700999999", "/admin");
  const row = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Одобрить", exact: true }) }).filter({ hasText: title });
  const reason = "Уберите рекламу из описания";
  await row.getByPlaceholder("Причина отказа").fill(reason);
  await row.getByRole("button", { name: "Отклонить", exact: true }).click();
  await expect(row).toHaveCount(0);

  const edited = await request.put(`/api/v1/ads/${id}`, { headers: seller, data: { ...data, description: "Три ящика" } });
  expect(edited.ok()).toBe(true);
  expect((await request.get(`/api/v1/ads/${id}`)).status()).toBe(404);
  const adminView = await page.request.get(`/ad/${id}`);
  expect(adminView.status()).toBe(200);
  expect((await adminView.text()).includes("На проверке у модератора")).toBe(true);

  await page.reload();
  await row.getByRole("button", { name: "Одобрить", exact: true }).click();
  await expect(row).toHaveCount(0);
  const visible = await request.get(`/api/v1/ads/${id}`);
  expect(visible.ok()).toBe(true);
  expect(responseSchemas.AdDetail.parse(await visible.json()).ad.description).toBe("Три ящика");

  const history = await request.get("/api/v1/me/ads", { headers: seller });
  expect(history.ok()).toBe(true);
  expect(responseSchemas.MyAds.parse(await history.json()).moderation).toEqual([
    expect.objectContaining({ adId: id, title, decision: "approved", reason: null }),
    expect.objectContaining({ adId: id, title, decision: "rejected", reason }),
  ]);
  expect((await request.get("/api/v1/me/ads")).status()).toBe(401);
  const adminListings = await page.request.get("/api/v1/me/ads");
  expect(responseSchemas.MyAds.parse(await adminListings.json()).moderation).toEqual([]);

  await page.context().clearCookies();
  await signIn(page, sellerPhone, "/profile");
  const notices = page.getByRole("heading", { name: "Уведомления модерации" }).locator("..");
  await expect(notices.getByText("Объявление одобрено")).toBeVisible();
  await expect(notices.getByText("Объявление отклонено")).toBeVisible();
  await expect(notices.getByText(reason)).toBeVisible();
  await expect(notices.getByRole("link", { name: title })).toHaveCount(2);
});
