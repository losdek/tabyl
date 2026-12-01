"use client";
import { useActionState } from "react";
export function ReportForm({ label = "Пожаловаться", reasons, reportAction }: {
  label?: string;
  reasons: readonly string[];
  reportAction: (form: FormData) => Promise<string>;
}) {
  const [msg, action, pending] = useActionState(async (_: string, f: FormData) => {
    try {
      return await reportAction(f);
    } catch {
      return "Не удалось отправить жалобу. Попробуйте ещё раз.";
    }
  }, "");
  return (
    <details className="text-sm">
      <summary className="pseudo inline-flex min-h-11 cursor-pointer list-none items-center text-mut [&::-webkit-details-marker]:hidden">{label}</summary>
      {msg === "Спасибо, модератор посмотрит" ? (
        <p role="status" className="mt-3">{msg}</p>
      ) : (
        <form action={action} className="mt-3 grid max-w-sm gap-2">
          <fieldset className="grid gap-1">
            <legend className="sr-only">Причина</legend>
            {reasons.map((r) => (
              <label key={r} className="flex min-h-9 items-center gap-2">
                <input type="radio" name="reason" required value={r} className="size-4 accent-[var(--ink)]" /> {r}
              </label>
            ))}
          </fieldset>
          <textarea name="note" rows={2} maxLength={500} aria-label="Что не так? (необязательно)" placeholder="Что не так? (необязательно)" className="rounded-[10px] bg-field p-3 text-base" />
          <button disabled={pending} className="h-11 justify-self-start rounded-[12px] bg-ink px-5 font-medium text-on-ink">Отправить</button>
          {msg && <p role="alert" className="text-danger">{msg}</p>}
        </form>
      )}
    </details>
  );
}
