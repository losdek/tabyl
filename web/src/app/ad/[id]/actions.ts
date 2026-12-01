"use server";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { getDb } from "@/db/client";
import { deleteAd, revealAdPhone, setAdStatus } from "@/server/ads";
import { ChatError, startConversation } from "@/server/chat";
import { report, ReportError } from "@/server/moderation";
import { currentUser, requireUser } from "@/server/session";

export async function writeToSeller(adId: string) {
  const user = await requireUser(`/ad/${adId}`);
  try {
    const c = await startConversation(await getDb(), adId, user.id);
    redirect(`/chats/${c.id}`);
  } catch (e) {
    if (e instanceof ChatError) redirect(`/ad/${adId}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
}

/** Reveal the seller's phone; counted, and only for signed-in visitors. */
export async function revealPhone(adId: string): Promise<{ phone: string } | { login: true } | { none: true }> {
  const user = await currentUser();
  if (!user) return { login: true };
  const phone = await revealAdPhone(await getDb(), adId);
  return phone ? { phone } : { none: true };
}

export async function changeStatus(adId: string, status: "active" | "sold" | "closed") {
  const user = await requireUser(`/ad/${adId}`);
  await setAdStatus(await getDb(), user.id, adId, status);
  refresh();
}

export async function removeAd(adId: string) {
  const user = await requireUser(`/ad/${adId}`);
  await deleteAd(await getDb(), user.id, adId);
  redirect("/profile?deleted=1");
}

export async function reportAd(adId: string, form: FormData): Promise<string> {
  const user = await currentUser();
  const reason = String(form.get("reason") ?? "");
  try {
    await report(await getDb(), user?.id ?? null, "ad", adId, reason, String(form.get("note") ?? ""));
    return "Спасибо, модератор посмотрит";
  } catch (error) {
    if (error instanceof ReportError) return error.message;
    throw error;
  }
}
