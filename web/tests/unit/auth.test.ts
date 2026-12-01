import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DB } from "@/db/client";
import { freshDb } from "./helpers";
import { AuthError, requestCode, userForGoogle, userForToken, verifyCode, type CodeSender } from "@/server/auth-core";
import { loginDestination } from "@/lib/login-destination";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";

let db: DB;
let last = "";
const send: CodeSender = async (_p, c) => {
  last = c;
};
beforeEach(async () => {
  db = await freshDb();
});

it("keeps post-login destinations within Tabyl", () => {
  expect(loginDestination("/search?city=osh#results")).toBe("/search?city=osh#results");
  for (const path of [undefined, "https://elsewhere.invalid", "//elsewhere.invalid", "/\\elsewhere.invalid", "/a/..//elsewhere.invalid"]) {
    expect(loginDestination(path)).toBe("/");
  }
});

it("links Google to the signed-in phone account without switching or replacing an account", async () => {
  const [owner, other] = await db.insert(users).values([
    { id: "owner", phone: "+996700101010" },
    { id: "other", phone: "+996700101011" },
  ]).returning();
  const provider = { sub: "google-owner", email: "seller@example.invalid" };
  expect(await userForGoogle(db, provider, owner)).toMatchObject({ id: owner.id, phone: owner.phone, googleSub: provider.sub });
  expect(await userForGoogle(db, provider)).toMatchObject({ id: owner.id });
  await expect(userForGoogle(db, provider, other)).rejects.toMatchObject({ code: "google_link" });
  await expect(userForGoogle(db, { sub: "another-google" }, owner)).rejects.toMatchObject({ code: "google_link" });
  expect(await userForGoogle(db, { sub: "new-google" })).toMatchObject({ phone: null, googleSub: "new-google" });
});

describe("phone sign-in", () => {
  it("requires production SMS settings and rejects undelivered codes", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TABYL_E2E", undefined);
    vi.stubEnv("TABYL_SECRET", "test-secret-with-at-least-32-characters");
    vi.stubEnv("TABYL_SMS_WEBHOOK_TOKEN", "test-webhook-token");
    vi.stubEnv("TABYL_SMS_WEBHOOK_URL", undefined);
    const fetchSms = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchSms);
    try {
      await expect(requestCode(db, "700000005")).rejects.toMatchObject({ code: "sms_unavailable" });
      vi.stubEnv("TABYL_SMS_WEBHOOK_URL", "http://sms.example.invalid");
      await expect(requestCode(db, "700000005")).rejects.toMatchObject({ code: "sms_unavailable" });
      expect(fetchSms).not.toHaveBeenCalled();

      const url = "https://sms.example.invalid/send";
      vi.stubEnv("TABYL_SMS_WEBHOOK_URL", url);
      fetchSms.mockResolvedValueOnce(new Response(null, { status: 502 }));
      await expect(requestCode(db, "700000005")).rejects.toMatchObject({ code: "sms_unavailable" });
      const failedCode = JSON.parse(String(fetchSms.mock.calls[0][1]?.body)).code;
      await expect(verifyCode(db, "700000005", failedCode)).rejects.toMatchObject({ code: "no_code" });
      fetchSms.mockResolvedValueOnce(new Response(null, { status: 204 }));
      await requestCode(db, "700000005");
      const [endpoint, options] = fetchSms.mock.calls[1];
      expect(String(endpoint)).toBe(url);
      expect(options).toMatchObject({ method: "POST", redirect: "error", headers: { Authorization: "Bearer test-webhook-token" } });
      const { code } = JSON.parse(String(options?.body));
      expect(code).toMatch(/^\d{6}$/);
      await expect(verifyCode(db, "700000005", code)).resolves.toHaveProperty("token");
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("signs in with the right code and creates one user per phone", async () => {
    await requestCode(db, "0700 123 456", send);
    const s = await verifyCode(db, "+996700123456", last);
    const u = await userForToken(db, s.token);
    expect(u?.phone).toBe("+996700123456");

    await requestCode(db, "700123456", send);
    const s2 = await verifyCode(db, "700123456", last);
    expect(s2.userId).toBe(s.userId);
  });

  it("rejects a wrong code and locks after five tries", async () => {
    await requestCode(db, "700000001", send);
    for (let i = 0; i < 5; i++) await expect(verifyCode(db, "700000001", "000000")).rejects.toThrow("Неверный код");
    await expect(verifyCode(db, "700000001", last)).rejects.toMatchObject({ code: "too_many_tries" });
  });

  it("limits codes per hour", async () => {
    for (let i = 0; i < 5; i++) await requestCode(db, "700000002", send);
    await expect(requestCode(db, "700000002", send)).rejects.toBeInstanceOf(AuthError);
  });

  it("rejects expired codes and bad phones", async () => {
    const past = new Date(Date.now() - 10 * 60_000);
    await requestCode(db, "700000003", send, past);
    await expect(verifyCode(db, "700000003", last)).rejects.toMatchObject({ code: "no_code" });
    await expect(requestCode(db, "12345", send)).rejects.toMatchObject({ code: "bad_phone" });
  });

  it("refuses banned users and kills their sessions", async () => {
    await requestCode(db, "700000004", send);
    const s = await verifyCode(db, "700000004", last);
    await db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, s.userId));
    expect(await userForToken(db, s.token)).toBeNull();
    await requestCode(db, "700000004", send);
    await expect(verifyCode(db, "700000004", last)).rejects.toMatchObject({ code: "banned" });
  });
});
