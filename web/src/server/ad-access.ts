import type { Ad } from "./ads";
import type { User } from "./auth-core";
import { isAdmin } from "./session";

export function canViewAd(ad: Pick<Ad, "status" | "userId">, user: User | null): boolean {
  return ad.status === "active" || ad.status === "sold" || user?.id === ad.userId || isAdmin(user);
}
