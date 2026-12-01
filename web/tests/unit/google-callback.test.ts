import { eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import type { DB } from "@/db/client";
import { users } from "@/db/schema";
import { GET } from "@/app/auth/google/callback/route";
import { freshDb } from "./helpers";

const mocks = vi.hoisted(() => ({
  db: undefined as DB | undefined,
  cookies: new Map<string, string>(),
  currentUser: vi.fn(),
  validateCode: vi.fn(),
  setSessionCookie: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => mocks.cookies.has(name) ? { value: mocks.cookies.get(name) } : undefined,
    delete: (name: string) => mocks.cookies.delete(name),
  }),
}));

vi.mock("@/db/client", async (original) => ({
  ...await original<typeof import("@/db/client")>(),
  getDb: async () => mocks.db,
}));

vi.mock("@/server/google", () => ({
  googleEnabled: () => true,
  google: () => ({ validateAuthorizationCode: mocks.validateCode }),
}));

vi.mock("@/server/session", () => ({ currentUser: mocks.currentUser, setSessionCookie: mocks.setSessionCookie }));

it("keeps an OAuth account link bound to the phone account that began it", async () => {
  const db = await freshDb();
  mocks.db = db;
  const [owner, other] = await db.insert(users).values([
    { id: "owner", phone: "+996700555001" },
    { id: "other", phone: "+996700555002" },
  ]).returning();
  const beginLink = () => {
    for (const [key, value] of Object.entries({ g_next: "/profile", g_link: owner.id, g_state: "state", g_verifier: "verifier" })) {
      mocks.cookies.set(key, value);
    }
  };
  const callback = new Request("http://localhost:3211/auth/google/callback?code=local-code&state=state");

  beginLink();
  mocks.currentUser.mockResolvedValue(other);
  const rejected = await GET(callback);
  expect(new URL(rejected.headers.get("location")!).search).toBe("?google=error");
  expect(mocks.validateCode).not.toHaveBeenCalled();
  expect(mocks.cookies.size).toBe(0);

  beginLink();
  mocks.currentUser.mockResolvedValue(owner);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = `${encode({ alg: "RS256" })}.${encode({ sub: "local-google" })}.c2ln`;
  mocks.validateCode.mockResolvedValue({ idToken: () => token });
  const linked = await GET(callback);
  expect(new URL(linked.headers.get("location")!).search).toBe("?google=linked");
  expect(mocks.validateCode).toHaveBeenCalledOnce();
  expect(mocks.validateCode).toHaveBeenCalledWith("local-code", "verifier");
  expect(mocks.setSessionCookie).not.toHaveBeenCalled();
  expect(mocks.cookies.size).toBe(0);
  const [saved] = await db.select().from(users).where(eq(users.id, owner.id));
  expect(saved.googleSub).toBe("local-google");
});
