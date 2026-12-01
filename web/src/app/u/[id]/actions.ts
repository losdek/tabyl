"use server";
import { refresh } from "next/cache";
import { getDb } from "@/db/client";
import { report, ReportError } from "@/server/moderation";
import { addReview, replyToReview, ReviewError } from "@/server/reviews";
import { currentUser } from "@/server/session";

export async function reviewAction(sellerId: string, _: string, form: FormData): Promise<string> {
  const user = await currentUser();
  if (!user) return "Войдите снова";
  try {
    await addReview(await getDb(), user.id, sellerId, Number(form.get("rating")), String(form.get("text") ?? ""));
    // no refresh here: the form would unmount (a review now exists) and swallow the thank-you
    return "ok";
  } catch (e) {
    if (e instanceof ReviewError) return e.message;
    throw e;
  }
}

export async function replyAction(reviewId: string, _: string, form: FormData): Promise<string> {
  const user = await currentUser();
  if (!user) return "Войдите снова";
  try {
    await replyToReview(await getDb(), user.id, reviewId, String(form.get("reply") ?? ""));
    refresh();
    return "ok";
  } catch (e) {
    if (e instanceof ReviewError) return e.message;
    throw e;
  }
}

export async function reportProfile(sellerId: string, form: FormData): Promise<string> {
  const user = await currentUser();
  if (!user) return "Войдите, чтобы отправить жалобу";
  try {
    await report(await getDb(), user.id, "user", sellerId, String(form.get("reason") ?? ""), String(form.get("note") ?? ""));
    return "Спасибо, модератор посмотрит";
  } catch (error) {
    if (error instanceof ReportError) return error.message;
    throw error;
  }
}
