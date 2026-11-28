// Recorridos de navegador real (Playwright) contra una Web ya levantada.
// Variables: E2E_WEB_URL (obligatoria), E2E_PRO_IDENTIFIER / E2E_PRO_PASSWORD,
// E2E_BROWSER_CHANNEL, E2E_HEADED=1 (modo demostración) y E2E_ARTIFACTS_DIR.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { chromium } from 'playwright-core';

const WEB_URL = process.env.E2E_WEB_URL;
if (!WEB_URL) {
  throw new Error('Falta E2E_WEB_URL (URL base de la Web a probar).');
}
const PRO_IDENTIFIER = process.env.E2E_PRO_IDENTIFIER;
const PRO_PASSWORD = process.env.E2E_PRO_PASSWORD;
const CHANNEL =
  process.env.E2E_BROWSER_CHANNEL ||
  (process.platform === 'win32' ? 'msedge' : 'chrome');
const HEADED = process.env.E2E_HEADED === '1';
const ARTIFACTS_DIR =
  process.env.E2E_ARTIFACTS_DIR || path.join(os.tmpdir(), 'couchonefit-e2e');
const TIMEOUT_MS = 20000;

const pageErrors = [];
let browser;
let shotCount = 0;

const url = (route) => new URL(route, WEB_URL).href;

async function newPage() {
  const context = await browser.newContext({
    serviceWorkers: 'block',
    locale: 'es-MX',
    viewport: { width: 1280, height: 800 },
  });
  context.setDefaultTimeout(TIMEOUT_MS);
  context.setDefaultNavigationTimeout(TIMEOUT_MS);
  const page = await context.newPage();
  page.on('pageerror', (error) => pageErrors.push(error.message));
  return page;
}

async function shot(page, slug) {
  shotCount += 1;
  const name = `${String(shotCount).padStart(2, '0')}-${slug}.png`;
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, name),
    fullPage: true,
  });
}

async function fillLogin(page, identifier, password) {
  await page.goto(url('/acceso'));
  await page.getByLabel('Usuario o correo').fill(identifier);
  await page.locator('#access-password').fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
}

before(async () => {
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  browser = await chromium.launch({
    channel: CHANNEL,
    headless: !HEADED,
    slowMo: HEADED ? 250 : 0,
  });
});

after(async () => {
  await browser?.close();
});

describe('Sitio público', () => {
  it('la página de inicio carga con su propuesta y los planes', async () => {
    const page = await newPage();
    await page.goto(url('/'));
    const title = page.getByRole('heading', { level: 1 });
    await title.waitFor();
    assert.match(await title.innerText(), /^Un solo sistema para tu cartera\./);
    await page
      .locator('#planes')
      .getByRole('heading', {
        level: 2,
        name: 'Elige según el tamaño de tu cartera.',
      })
      .waitFor();
    await shot(page, 'inicio');
    await page.context().close();
  });

  it('una ruta protegida sin sesión redirige al inicio de sesión', async () => {
    const page = await newPage();
    await page.goto(url('/app/clientes'));
    await page.waitForURL(/\/acceso/);
    await page.getByRole('heading', { name: 'Inicia sesión' }).waitFor();
    await shot(page, 'ruta-protegida');
    await page.context().close();
  });

  it('un usuario inexistente es rechazado sin abrir sesión', async () => {
    const page = await newPage();
    await fillLogin(
      page,
      'qa.e2e.noexiste',
      crypto.randomBytes(15).toString('base64url')
    );
    await page.getByRole('alert').first().waitFor();
    assert.match(new URL(page.url()).pathname, /^\/acceso\/?$/);
    await shot(page, 'acceso-rechazado');
    await page.context().close();
  });
});

describe(
  'Panel profesional',
  {
    skip:
      PRO_IDENTIFIER && PRO_PASSWORD
        ? false
        : 'Faltan E2E_PRO_IDENTIFIER y E2E_PRO_PASSWORD.',
  },
  () => {
    let page;
    let clientName;

    before(async () => {
      page = await newPage();
    });

    after(async () => {
      await page?.context().close();
    });

    it('inicia sesión con la cuenta QA', async () => {
      await fillLogin(page, PRO_IDENTIFIER, PRO_PASSWORD);
      await page.waitForURL(/\/app\/?$/);
      await shot(page, 'panel');
    });

    it('abre la cartera de clientes', async () => {
      await page.getByRole('link', { name: 'Clientes', exact: true }).click();
      await page.waitForURL(/\/app\/clientes\/?$/);
      await page.locator('li h3 a[href^="/app/clientes/"]').first().waitFor();
      await shot(page, 'cartera');
    });

    it('abre el expediente de un cliente', async () => {
      const link = page.locator('li h3 a[href^="/app/clientes/"]').first();
      clientName = (await link.innerText()).trim();
      await link.click();
      await page.waitForURL(/\/app\/clientes\/[^/]+$/);
      const title = page.getByRole('heading', { level: 1 });
      await title.waitFor();
      assert.equal((await title.innerText()).trim(), clientName);
      await shot(page, 'expediente');
    });

    it('cierra sesión', async () => {
      await page.getByRole('button', { name: /^Menú de cuenta de/ }).click();
      await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
      const discard = page.getByRole('button', {
        name: 'Cerrar sesión y descartar',
      });
      const done = page.getByText('Cerraste tu sesión correctamente.');
      await discard.or(done).first().waitFor();
      if (await discard.isVisible()) await discard.click();
      await done.waitFor();
      await shot(page, 'sesion-cerrada');
    });
  }
);

it('la Web no lanzó errores de JavaScript', () => {
  assert.deepEqual(pageErrors, []);
});
