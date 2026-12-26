const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const STORAGE_KEY = "mi_diario_comidas_v1";
const PORT = 43179;
const BASE_URL = `http://127.0.0.1:${PORT}/`;

function loadPlaywright() {
  if (process.env.PLAYWRIGHT_MODULE) return require(process.env.PLAYWRIGHT_MODULE);
  try {
    return require("playwright");
  } catch {
    const cache = path.join(os.homedir(), "AppData", "Local", "npm-cache", "_npx");
    if (fs.existsSync(cache)) {
      for (const entry of fs.readdirSync(cache)) {
        const candidate = path.join(cache, entry, "node_modules", "playwright");
        if (fs.existsSync(candidate)) return require(candidate);
      }
    }
    throw new Error("Instala las dependencias con npm install antes de ejecutar las pruebas.");
  }
}

let serverProcess;
let browser;

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(BASE_URL);
      if (response.ok) return;
    } catch {
      // El servidor todavía está iniciando.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("El servidor de pruebas no inició a tiempo.");
}

async function newMobileContext(options = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36",
    acceptDownloads: true
  });
  if (options.initScript) await context.addInitScript(options.initScript);
  return context;
}

async function completeProfile(page) {
  await page.locator("#profileDialog").waitFor({ state: "visible" });
  await page.locator("#pfSex").selectOption("female");
  await page.locator("#pfAge").fill("30");
  await page.locator("#pfWeight").fill("65");
  await page.locator("#pfHeight").fill("165");
  await page.locator("#pfActivity").selectOption("light");
  await page.locator("#pfGoal").selectOption("maintain");
  await page.locator("#btnSaveProfile").click();
  await page.locator("#profileDialog").waitFor({ state: "hidden" });
}

async function readStoredData(page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORAGE_KEY);
}

function totalWater(data) {
  return Object.values(data.days).reduce((total, day) => total + (Number(day.water) || 0), 0);
}

before(async () => {
  serverProcess = spawn(process.execPath, ["scripts/serve.js"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT) },
    stdio: ["ignore", "pipe", "pipe"]
  });
  await waitForServer();
  browser = await loadPlaywright().chromium.launch({ headless: true });
});

after(async () => {
  if (browser) await browser.close();
  if (serverProcess) serverProcess.kill();
});

test("la app instalable guarda, sobrevive recargas y funciona sin conexión", async () => {
  const context = await newMobileContext();
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto(BASE_URL);
  await completeProfile(page);
  await page.locator("#saveBadge").waitFor({ hasText: "Guardado en este dispositivo" });
  assert.equal(totalWater(await readStoredData(page)), 0);

  await page.locator("#addWater").click();
  await page.locator("#saveBadge").waitFor({ hasText: "Guardado en este dispositivo" });
  assert.equal(totalWater(await readStoredData(page)), 1);

  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  assert.equal(totalWater(await readStoredData(page)), 1);

  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("#addWater").click();
  await page.locator("#saveBadge").waitFor({ hasText: "Guardado en este dispositivo" });
  assert.equal(totalWater(await readStoredData(page)), 2);
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  assert.equal(totalWater(await readStoredData(reopened)), 2);
  assert.match(await reopened.locator("#installGuideText").textContent(), /celular|Android|menú/i);
  assert.deepEqual(pageErrors, []);
  await context.close();
});

test("una escritura rechazada se marca como pendiente y se reintenta sin perder datos", async () => {
  const context = await newMobileContext();
  const page = await context.newPage();
  await page.goto(BASE_URL);
  await completeProfile(page);
  await page.locator("#addWater").click();
  assert.equal(totalWater(await readStoredData(page)), 1);

  await page.evaluate(() => {
    window.__originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function setItem() {
      throw new DOMException("Almacenamiento lleno", "QuotaExceededError");
    };
  });
  await page.locator("#addWater").click();
  await page.locator("#saveBadge").waitFor({ hasText: "Cambios sin guardar" });
  assert.equal(await page.locator("#storageBanner").isVisible(), true);
  assert.equal(await page.locator("#btnStorageRetry").isVisible(), true);
  assert.equal(totalWater(await readStoredData(page)), 1, "la última copia guardada debe permanecer intacta");

  await page.evaluate(() => {
    Storage.prototype.setItem = window.__originalSetItem;
  });
  await page.locator("#btnStorageRetry").click();
  await page.locator("#saveBadge").waitFor({ hasText: "Guardado en este dispositivo" });
  assert.equal(totalWater(await readStoredData(page)), 2, "el reintento debe incluir los cambios pendientes");
  assert.equal(await page.locator("#storageBanner").isVisible(), false);
  await context.close();
});

test("un navegador con almacenamiento bloqueado nunca anuncia que guardó", async () => {
  const context = await newMobileContext({
    initScript: `
      Storage.prototype.getItem = function () { throw new DOMException("Bloqueado", "SecurityError"); };
      Storage.prototype.setItem = function () { throw new DOMException("Bloqueado", "SecurityError"); };
    `
  });
  const page = await context.newPage();
  await page.goto(BASE_URL);
  assert.equal(await page.locator("#saveBadge").textContent(), "Guardado no disponible");
  assert.equal(await page.locator("#btnStorageRetry").isVisible(), false);
  assert.equal(await page.locator("#storageBanner").getAttribute("hidden"), null);
  await context.close();
});

test("los datos ilegibles no se sobrescriben y pueden recuperarse con un respaldo", async () => {
  const corruptRaw = "{esto-no-es-json";
  const context = await newMobileContext({
    initScript: `localStorage.setItem("${STORAGE_KEY}", ${JSON.stringify(corruptRaw)});`
  });
  const page = await context.newPage();
  await page.goto(BASE_URL);
  await page.locator("#recoveryDialog").waitFor({ state: "visible" });
  assert.equal(await page.locator("#profileDialog").isVisible(), false);
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY), corruptRaw);
  assert.equal(await page.evaluate(() => saveData()), false);
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY), corruptRaw);

  await page.locator("#recoveryImportFile").setInputFiles({
    name: "dañado.json",
    mimeType: "application/json",
    buffer: Buffer.from("no-es-json")
  });
  await page.locator("#recoveryMessage").waitFor({ hasText: "no es un JSON correcto" });
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY), corruptRaw);

  const backup = {
    version: 4,
    profile: null,
    days: { "2026-12-25": { foods: [], water: 3, exercises: [] } },
    customFoods: [],
    settings: {}
  };
  await page.locator("#recoveryImportFile").setInputFiles({
    name: "respaldo.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup))
  });
  await page.locator("#recoveryDialog").waitFor({ state: "hidden" });
  const restored = await readStoredData(page);
  assert.equal(totalWater(restored), 3);
  assert.equal(await page.locator("#saveBadge").textContent(), "Guardado en este dispositivo");
  await context.close();
});

test("exportar y restaurar respaldos usa el formato existente y no reemplaza datos ante errores", async () => {
  const context = await newMobileContext();
  const page = await context.newPage();
  await page.goto(BASE_URL);
  await completeProfile(page);
  await page.locator("#addWater").click();

  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "canShare", { configurable: true, value: undefined });
  });
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnExport").click();
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /^respaldo_comidas_\d{4}-\d{2}-\d{2}\.json$/);
  const exported = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
  assert.equal(exported.version, 4);
  assert.equal(totalWater(exported), 1);
  assert.equal(Object.hasOwn(exported, "online"), false);

  await page.locator("#importFile").setInputFiles({
    name: "invalido.json",
    mimeType: "application/json",
    buffer: Buffer.from("{invalido")
  });
  await page.locator("#toast").waitFor({ hasText: "no es un JSON correcto" });
  assert.equal(totalWater(await readStoredData(page)), 1);

  exported.days["2026-12-25"].water = 7;
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#importFile").setInputFiles({
    name: "respaldo.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(exported))
  });
  await page.locator("#toast").waitFor({ hasText: "Datos restaurados y guardados" });
  assert.equal(totalWater(await readStoredData(page)), 7);
  await context.close();
});

test("el paquete instalable contiene manifiesto, iconos y una caché limitada al mismo origen", async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.icons.some((icon) => icon.purpose === "maskable"), true);
  for (const icon of manifest.icons) assert.equal(fs.existsSync(path.join(ROOT, icon.src)), true);

  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.match(html, /rel="manifest"/);
  assert.match(html, /navigator\.serviceWorker\.register/);
  assert.match(html, /localStorage\.getItem\(STORAGE_KEY\) !== serialized/);

  const context = await newMobileContext();
  const page = await context.newPage();
  await page.goto(BASE_URL);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const cacheUrls = await page.evaluate(async () => {
    const names = await caches.keys();
    const urls = [];
    for (const name of names) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) urls.push(request.url);
    }
    return urls;
  });
  assert.equal(cacheUrls.length >= 6, true);
  assert.equal(cacheUrls.every((url) => url.startsWith(BASE_URL)), true);
  await context.close();
});
