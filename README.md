# Табыл

Classifieds marketplace for Kyrgyzstan: website (`web/`) and Android app (`mobile/`).

Tabyl's original code is under the [MIT License](LICENSE). The [third-party notices](docs/third-party/README.md) cover bundled fonts, sample photos and dependencies. See the [store release guide](docs/store-release.md) for Apple and Google requirements.

## Website

Use Node.js 24.

```sh
cd web
npm ci
npm run dev          # http://localhost:3000 — sign-in codes print in this terminal
npm run check        # types + lint + unit tests
npm run build && npm run e2e   # end-to-end tests on a throwaway database
```

Admins: start with `TABYL_ADMIN_PHONES=+996700123456 npm run dev`.
Data lives in `web/.data/pglite` (Postgres inside the app) and photos in `web/storage`.

To open a local demo with sample listings, start the server from `web/` after installing dependencies.

```sh
TABYL_PREVIEW=1 TABYL_ORIGIN=http://127.0.0.1:3200 TABYL_DB_DIR=.data/demo TABYL_STORAGE_DIR=.data/demo-photos npm run dev -- --hostname 127.0.0.1 --port 3200
```

Run `curl -fsS -X POST http://127.0.0.1:3200/api/dev/preview-seed -o /dev/null` once from another terminal, then open `http://127.0.0.1:3200`.

From `web/`, run `npx playwright install chromium` once, then `npm run lhci` to check the mobile performance budgets.
The command builds the site, seeds a temporary loopback backend and saves reports under `web/.lighthouseci/`.
It measures LCP and scripted INP on home, search and a listing, plus gzipped homepage JavaScript and local search response time.
A missed budget returns a nonzero exit code.

## Continuous integration

The GitHub Actions workflow checks types, lint, unit tests, the production web build and Chromium tests on pushes to `main` and on pull requests. It also builds the Android QA app and its instrumentation test APK. Run the Android UI tests with the emulator command below.

Choose **Run workflow** and enable **Check mobile Lighthouse performance budgets** to run the performance gate using the same production build. The homepage JavaScript budget is currently open.

## Android emulator

Use JDK 21 and an Android SDK with API 37 installed. Point `JAVA_HOME` and `ANDROID_HOME` at those installations.

```sh
cd web
npm run dev -- --port 3200
```

With the emulator running, use another terminal from the project root.

```sh
cd mobile
./gradlew :androidApp:installDebug
adb shell am start -n kg.tabyl/kg.tabyl.app.MainActivity
```

The debug app connects to the web server at `http://10.0.2.2:3200`. For local release artifacts, run `./gradlew :androidApp:assembleRelease :androidApp:bundleRelease` from `mobile/`.
To sign both artifacts, set `TABYL_RELEASE_KEYSTORE` to the absolute keystore path and supply `TABYL_RELEASE_STORE_PASSWORD`, `TABYL_RELEASE_KEY_ALIAS` and `TABYL_RELEASE_KEY_PASSWORD` through the environment. Without a configured keystore, the release artifacts are unsigned.

The packaged `android/Tabyl-debug.apk` can be installed with `adb install android/Tabyl-debug.apk` from the extracted project root. Start the local demo on port 3200 first.

Run the Android UI suite from the project root with an emulator running and the web dependencies installed.

```sh
./mobile/test-android.sh
```

The script starts a loopback backend on port 3210 with a temporary database and payment stub. The tests use the separate `kg.tabyl.qa` app and clear its data between cases. Set `ANDROID_SERIAL` when more than one emulator is running.

Run `./mobile/test-android.sh --startup` to measure Android cold startup. It uses a separately installed, minified `kg.tabyl.benchmark` build and reports the median time to first display from five cold launches. The command returns a nonzero exit code if the median reaches 1,000 ms.

Docs: `docs/api.md` (app API), `docs/deploy.md` (going live), `plans/pending/tabyl-mvp.md` (plan and progress).
Design: `design/directions/soft.html` (chosen UI), `design/logo/` (logo kit and generator).
