# Hosting Tabyl

1. **Host and database** — for a single Node.js 24 instance, use durable disk storage for the existing PGlite database. Set `TABYL_DB_DIR` to the database path and back it up. For a multi-instance deployment, move to managed PostgreSQL with `pg_trgm` and update `web/src/db/client.ts` to use Postgres.js with `DATABASE_URL`. Migrations are in `web/drizzle/`.
2. **Photos** — set `TABYL_STORAGE_DIR` to a separate durable directory on the single host. For multiple instances, move uploaded files behind the same `/media/p/...` URLs to shared object storage.
3. **Chat live updates** — with more than one server process, replace the in-process bus in `server/chat.ts` with Postgres `LISTEN/NOTIFY`.
4. **SMS** — configure an HTTPS gateway via `TABYL_SMS_WEBHOOK_URL` and `TABYL_SMS_WEBHOOK_TOKEN`. Tabyl sends a JSON POST with `phone` and `code`, authenticated with the configured Bearer token. Your gateway must deliver that code through your SMS provider and return a 2xx status only when accepted. Keep codes and tokens out of gateway logs. When SMS settings are missing or delivery fails, Tabyl rejects production phone sign-in with HTTP 503.
5. **Environment**
   - `TABYL_SECRET` (random, 32+ chars), `TABYL_ORIGIN` (public HTTPS URL), `TABYL_ADMIN_PHONES`. Leave `TABYL_E2E` and `TABYL_PREVIEW` unset on the public host.
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` — register `<TABYL_ORIGIN>/auth/google/callback` as the redirect URI. Both values enable Google sign-in and account linking on the website.
   - `FREEDOM_MERCHANT_ID`, `FREEDOM_SECRET`, `FREEDOM_TESTING=1` until live; result URL `<origin>/api/pay/freedom/result`
6. **Legal** — have a lawyer check `/privacy` and `/rules` against the KR personal-data law before launch.

From `web/`, run `npm ci`, `npm run build`, and `npm start -- --hostname 127.0.0.1 --port 3000` behind a TLS reverse proxy. Set `TABYL_ORIGIN` in both the build and runtime environments. Configure the proxy to pass through streaming for chat. Keep the service to one instance while it uses local storage and the in-process chat bus. [Next.js self-hosting guide](https://nextjs.org/docs/app/guides/self-hosting)
