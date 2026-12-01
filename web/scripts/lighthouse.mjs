import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { chromium } from "@playwright/test";
import { startFlow } from "lighthouse";
import puppeteer from "puppeteer-core";

const budgets = { lcp: 1500, inp: 200, homeJs: 120_000, searchResponse: 150 };
const query = "thinkpad";
const reportRoot = ".lighthouseci";
const run = new AbortController();

function startServer(fixture) {
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "0"], {
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: "1",
      TABYL_E2E: "1",
      TABYL_DB_DIR: path.join(fixture, "db"),
      TABYL_STORAGE_DIR: path.join(fixture, "photos"),
      FREEDOM_MERCHANT_ID: "",
      FREEDOM_SECRET: "",
    },
    signal: run.signal,
    stdio: ["ignore", "pipe", "inherit"],
  });
  const closed = new Promise((resolve) => server.once("close", resolve));
  const origin = new Promise((resolve, reject) => {
    let output = "";
    const timer = setTimeout(() => reject(new Error("The Lighthouse server did not start within 15 seconds")), 15_000);
    server.once("error", reject);
    server.once("close", (code) => {
      clearTimeout(timer);
      reject(new Error(`The Lighthouse server exited during startup (${code})`));
    });
    const readOrigin = (chunk) => {
      output += chunk;
      const match = output.match(/\bLocal:\s+(http:\/\/127\.0\.0\.1:\d+)\b/);
      if (!match) return;
      clearTimeout(timer);
      server.stdout.off("data", readOrigin);
      server.stdout.resume();
      resolve(match[1]);
    };
    server.stdout.on("data", readOrigin);
  });
  return { origin, closed, stop: () => server.kill() };
}

async function request(origin, route, options) {
  const response = await fetch(new URL(route, origin), {
    redirect: "error",
    signal: AbortSignal.any([run.signal, AbortSignal.timeout(15_000)]),
    ...options,
  });
  if (!response.ok) throw new Error(`${options?.method ?? "GET"} ${route} returned HTTP ${response.status}`);
  return response;
}

async function seed(origin) {
  const phone = "+996700100200";
  const post = async (route, data, headers) => request(origin, route, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(data),
  });
  await post("/api/v1/auth/code", { phone });
  const { code } = await (await request(origin, `/api/dev/last-code?phone=${encodeURIComponent(phone)}`)).json();
  const { token } = await (await post("/api/v1/auth/verify", { phone, code })).json();
  const headers = { Authorization: `Bearer ${token}` };
  const listings = [
    { title: "Ноутбук Lenovo ThinkPad T14", type: "Ноутбуки", price: 38_000, photo: "laptop" },
    { title: "Холодильник Indesit", type: "Бытовая техника", price: 15_000, photo: "fridge", category: "home" },
    { title: "Серый диван", type: "Мебель", price: 18_000, photo: "sofa", category: "home" },
    { title: "Письменный стол", type: "Мебель", price: 6500, category: "home" },
    { title: "iPhone 15 Pro", type: "Телефоны", price: 60_000, photo: "iphone" },
    { title: "Ноутбук Lenovo ThinkPad X1", type: "Ноутбуки", price: 42_000 },
  ];
  let detail;
  for (const { title, type, price, photo, category = "electronics" } of listings) {
    const photoIds = [];
    if (photo) {
      const body = new FormData();
      body.append("file", new Blob([await readFile(`../design/directions/img/${photo}.webp`)], { type: "image/webp" }), `${photo}.webp`);
      const upload = await request(origin, "/api/upload", { method: "POST", headers, body });
      photoIds.push((await upload.json()).id);
    }
    const created = await post("/api/v1/ads", { title, category, price, city: "bishkek", currency: "KGS", attrs: { type }, photoIds }, headers);
    const { id } = await created.json();
    if (!detail) detail = `/ad/${id}`;
  }
  return detail;
}

async function measureRoute(browser, origin, reportDir, { name, route, interact }) {
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    await page.setViewport({ width: 412, height: 823, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true });
    const flow = await startFlow(page, {
      name: `Tabyl ${name}`,
      flags: { throttlingMethod: "devtools", screenEmulation: { disabled: true }, logLevel: "silent" },
    });
    await flow.navigate(new URL(route, origin).href, { onlyCategories: ["performance", "accessibility"] });
    await flow.startTimespan({ onlyAudits: ["interaction-to-next-paint"] });
    await interact(page);
    // Capture the paint for the final interaction before stopping the trace.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await flow.endTimespan();
    const report = await flow.createFlowResult();
    await writeFile(path.join(reportDir, `${name}.json`), JSON.stringify(report, null, 2));
    const [{ lhr: navigation }, { lhr: timespan }] = report.steps;
    return {
      lcp: navigation.audits["largest-contentful-paint"]?.numericValue,
      inp: timespan.audits["interaction-to-next-paint"]?.numericValue,
      scripts: navigation.audits["network-requests"]?.details?.items,
    };
  } finally {
    await context.close();
  }
}

async function homeJsSize(origin, requests) {
  const scripts = new Set(requests
    .filter(({ url, resourceType }) => new URL(url).origin === origin && resourceType === "Script")
    .map(({ url }) => url));
  if (scripts.size === 0) throw new Error("The homepage audit recorded no first-load scripts");
  let size = 0;
  for (const url of scripts) {
    const response = await request(origin, url);
    size += gzipSync(Buffer.from(await response.arrayBuffer())).byteLength;
  }
  return size;
}

await mkdir(reportRoot, { recursive: true });
const reportDir = await mkdtemp(path.join(reportRoot, "run-"));
const fixture = await mkdtemp(path.join(tmpdir(), "tabyl-lighthouse-"));
const interrupt = (signal) => {
  process.exitCode = signal === "SIGINT" ? 130 : 143;
  run.abort();
};
process.once("SIGINT", interrupt);
process.once("SIGTERM", interrupt);
const server = startServer(fixture);
let browser;
try {
  const origin = await server.origin;
  const detail = await seed(origin);
  browser = await puppeteer.launch({
    executablePath: chromium.executablePath(), args: ["--no-sandbox"], signal: run.signal,
    handleSIGINT: false, handleSIGTERM: false,
  });
  const typeQuery = async (page) => {
    await page.tap('input[name="q"]');
    await page.keyboard.type(query);
  };
  const routes = [
    { name: "home", route: "/", interact: async (page) => {
      await typeQuery(page);
      await page.waitForSelector('[role="option"]', { visible: true });
    } },
    { name: "search", route: "/search?city=all", interact: async (page) => {
      await typeQuery(page);
      await page.waitForFunction((value) => (
        new URL(location.href).searchParams.get("q") === value && document.querySelectorAll("main article").length === 2
      ), {}, query);
    } },
    { name: "detail", route: detail, interact: async (page) => {
      await page.tap('main button[aria-label="В избранное"]');
      await page.waitForSelector('main button[aria-label="Убрать из избранного"]', { visible: true });
    } },
  ];
  const results = [];
  const check = (name, value, limit, unit, inclusive = false) => {
    const passed = Number.isFinite(value) && (inclusive ? value <= limit : value < limit);
    results.push({ name, value: value ?? null, limit, unit, passed });
    console.log(`${passed ? "PASS" : "FAIL"} ${name} ${Number.isFinite(value) ? `${value.toFixed(1)} ${unit}` : "unavailable"} (target ${inclusive ? "≤" : "<"} ${limit} ${unit})`);
  };
  for (const route of routes) {
    const { lcp, inp, scripts } = await measureRoute(browser, origin, reportDir, route);
    check(`${route.name} LCP`, lcp, budgets.lcp, "ms");
    check(`${route.name} INP`, inp, budgets.inp, "ms");
    if (route.name === "home") check("home gzipped JS", await homeJsSize(origin, scripts), budgets.homeJs, "bytes", true);
  }
  const search = "/search?city=all&q=lenovo";
  const started = performance.now();
  const html = await (await request(origin, search)).text();
  const searchResponse = performance.now() - started;
  if (!html.includes("Ноутбук Lenovo ThinkPad T14")) throw new Error("The search response did not contain the seeded listing");
  check("search local response", searchResponse, budgets.searchResponse, "ms", true);
  await writeFile(path.join(reportDir, "budgets.json"), JSON.stringify(results, null, 2));
  if (results.some(({ passed }) => !passed)) process.exitCode = 1;
} catch (error) {
  if (!run.signal.aborted) throw error;
} finally {
  server.stop();
  try {
    if (browser?.connected) await browser.close();
  } finally {
    await server.closed;
    await rm(fixture, { recursive: true, force: true });
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
    console.log(`Local reports: ${reportDir}`);
  }
}
