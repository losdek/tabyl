"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { reportMessageAction } from "../actions";

export function MessageReport({ id, reasons, close, reported }: {
  id: string;
  reasons: readonly string[];
  close: () => void;
  reported: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => { dialog.current?.showModal(); }, []);

  return (
    <dialog ref={dialog} onClose={close} aria-labelledby="report-message-title"
      className="m-auto w-[calc(100%_-_2rem)] max-w-sm rounded-[16px] bg-card p-5 text-fg backdrop:bg-black/45"
      onCancel={(event) => { if (pending) event.preventDefault(); }}>
      <h2 id="report-message-title" className="text-lg font-medium">Жалоба на сообщение</h2>
      <form className="mt-3 grid gap-3" onSubmit={(event) => {
        event.preventDefault();
        const reason = String(new FormData(event.currentTarget).get("reason") ?? "");
        setError(null);
        start(async () => {
          try {
            const issue = await reportMessageAction(id, reason);
            if (issue) setError(issue);
            else {
              dialog.current?.close();
              reported();
            }
          } catch {
            setError("Не удалось отправить жалобу. Попробуйте ещё раз.");
          }
        });
      }}>
        <fieldset disabled={pending}>
          <legend className="sr-only">Причина жалобы</legend>
          {reasons.map((reason) => <label key={reason} className="flex min-h-10 items-center gap-2 text-sm">
            <input type="radio" name="reason" value={reason} required className="size-4 accent-[var(--ink)]" />{reason}
          </label>)}
        </fieldset>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <button disabled={pending} className="min-h-11 rounded-[12px] bg-ink px-4 text-sm font-medium text-on-ink disabled:opacity-60">
            {pending ? "Отправляем…" : "Отправить жалобу"}
          </button>
          <button type="button" disabled={pending} onClick={() => dialog.current?.close()} className="pseudo min-h-11 px-1 text-sm">Отмена</button>
        </div>
      </form>
    </dialog>
  );
}
