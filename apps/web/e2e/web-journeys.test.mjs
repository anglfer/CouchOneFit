// Recorridos de navegador real (Playwright) contra una Web ya levantada.
// Variables: E2E_WEB_URL (obligatoria), E2E_PRO_IDENTIFIER / E2E_PRO_PASSWORD,
// E2E_ADMIN_IDENTIFIER / E2E_ADMIN_PASSWORD, E2E_FULL_FLOW=1,
// E2E_OBSERVABILITY_ENV, E2E_BROWSER_CHANNEL, E2E_HEADED=1, E2E_SLOW_MO y
// E2E_ARTIFACTS_DIR.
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
const ADMIN_IDENTIFIER = process.env.E2E_ADMIN_IDENTIFIER;
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD;
const FULL_FLOW = process.env.E2E_FULL_FLOW === '1';
const OBSERVABILITY_ENV = process.env.E2E_OBSERVABILITY_ENV || 'local';
const CHANNEL =
  process.env.E2E_BROWSER_CHANNEL ||
  (process.platform === 'win32' ? 'msedge' : 'chrome');
const HEADED = process.env.E2E_HEADED === '1';
const SLOW_MO = HEADED ? Number(process.env.E2E_SLOW_MO || 350) : 0;
const ARTIFACTS_DIR =
  process.env.E2E_ARTIFACTS_DIR || path.join(os.tmpdir(), 'couchonefit-e2e');
const TIMEOUT_MS = 25000;

const pageErrors = [];
let browser;
let shotCount = 0;

const url = (route) => new URL(route, WEB_URL).href;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function newPage() {
  const context = await browser.newContext({
    serviceWorkers: 'block',
    locale: 'es-MX',
    viewport: { width: 1360, height: 860 },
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

async function openAccountMenu(page) {
  await page
    .locator('button[aria-label^="Menú de cuenta de"]:visible')
    .first()
    .click();
}

async function logoutFromWorkspace(page) {
  await openAccountMenu(page);
  await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
  const discard = page.getByRole('button', {
    name: 'Cerrar sesión y descartar',
  });
  const done = page.getByText('Cerraste tu sesión correctamente.');
  await discard.or(done).first().waitFor();
  if (await discard.isVisible()) await discard.click();
  await done.waitFor();
}

before(async () => {
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  browser = await chromium.launch({
    channel: CHANNEL,
    headless: !HEADED,
    slowMo: SLOW_MO,
  });
});

after(async () => {
  await browser?.close();
});

describe('Sitio público y seguridad', () => {
  it('la página de inicio carga con su propuesta, planes y aviso de privacidad', async () => {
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

    await page.goto(url('/privacidad'));
    await page
      .getByRole('heading', {
        level: 1,
        name: 'Privacidad y condiciones de uso',
      })
      .waitFor();
    await shot(page, 'privacidad');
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
    let clientName = 'Sofía Morales E2E';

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
      await page
        .getByRole('navigation', { name: 'Panel profesional', exact: true })
        .getByRole('link', { name: 'Clientes', exact: true })
        .click();
      await page.waitForURL(/\/app\/clientes\/?$/);
      await page.locator('li h3 a[href^="/app/clientes/"]').first().waitFor();
      await shot(page, 'cartera');
    });

    it(
      'registra un nuevo cliente desde la Web',
      { skip: !FULL_FLOW },
      async () => {
        const summary = page.locator('summary', {
          hasText: 'Nuevo expediente',
        });
        await summary.waitFor();
        const details = summary.locator('..');
        const isOpen = await details.evaluate((el) => el.hasAttribute('open'));
        if (!isOpen) await summary.click();

        await page.getByLabel('Nombre completo').fill(clientName);
        await page.getByLabel('Fecha de nacimiento').fill('1996-05-15');
        await page.getByLabel('Estatura (cm)').fill('168');
        await page.getByLabel('Peso base (kg)').fill('66.5');
        await page
          .getByLabel('Objetivo (opcional)')
          .selectOption('Recomposición corporal');
        await page.getByRole('button', { name: 'Crear expediente' }).click();
        await page
          .getByText('El expediente se guardó correctamente.')
          .waitFor();
        await shot(page, 'cliente-creado');
      }
    );

    it('abre el expediente del cliente', async () => {
      if (FULL_FLOW) {
        await page
          .getByRole('link', { name: 'Abrir expediente nuevo' })
          .click();
      } else {
        const link = page.locator('li h3 a[href^="/app/clientes/"]').first();
        clientName = (await link.innerText()).trim();
        await link.click();
      }
      await page.waitForURL(/\/app\/clientes\/[^/]+$/);
      const title = page.getByRole('heading', { level: 1 });
      await title.waitFor();
      assert.equal((await title.innerText()).trim(), clientName);
      await shot(page, 'expediente');
    });

    it('edita datos base del expediente', { skip: !FULL_FLOW }, async () => {
      await page.getByRole('button', { name: 'Editar datos base' }).click();
      await page.getByRole('button', { name: 'Guardar cambios' }).waitFor();
      await page.getByLabel('Peso base (kg)').fill('66');
      await page.getByRole('button', { name: 'Guardar cambios' }).click();
      await page.getByText('Los cambios se guardaron correctamente.').waitFor();
      await shot(page, 'expediente-editado');
    });

    it('registra una evaluación física', { skip: !FULL_FLOW }, async () => {
      await page
        .getByRole('navigation', { name: 'Secciones del cliente' })
        .getByRole('link', { name: 'Evaluación' })
        .click();
      await page.waitForURL(/\/app\/clientes\/[^/]+\/evaluacion\/?$/);
      await page.getByRole('link', { name: 'Nueva evaluación' }).click();
      await page.waitForURL(/\/app\/clientes\/[^/]+\/evaluacion\/nueva\/?$/);

      await page.locator('#assessment-weightKg').fill('66.0');
      await page.locator('#assessment-heightCm').fill('168');
      await page.locator('#assessment-waistCm').fill('74.5');
      await page.locator('#assessment-hipCm').fill('96.0');
      await page.getByRole('button', { name: 'Guardar evaluación' }).click();
      await page.getByText('La evaluación se guardó correctamente.').waitFor();
      await shot(page, 'evaluacion-guardada');
    });

    it(
      'asigna y activa un plan de entrenamiento',
      { skip: !FULL_FLOW },
      async () => {
        await page
          .getByRole('navigation', { name: 'Secciones del cliente' })
          .getByRole('link', { name: 'Entrenamiento' })
          .click();
        await page.waitForURL(/\/app\/clientes\/[^/]+\/entrenamiento\/?$/);
        await page.getByRole('button', { name: /Empezar desde cero/ }).click();

        await page
          .locator('input[placeholder="Ej. Fuerza 4 días"]')
          .fill('Rutina Fuerza E2E');
        await page
          .getByRole('group', { name: 'Tipo de día' })
          .getByRole('button', { name: 'Entrenamiento' })
          .click();
        await page.getByRole('button', { name: 'Añadir ejercicios' }).click();

        const catalogItem = page.locator('.training-catalog-item').first();
        const customButton = page.getByRole('button', {
          name: 'Crear ejercicio propio',
        });
        await catalogItem.or(customButton).first().waitFor();
        if (await catalogItem.isVisible()) {
          await catalogItem.click();
          await page.getByRole('button', { name: /^Listo/ }).click();
        } else {
          await customButton.click();
        }

        await page.getByRole('button', { name: 'Guardar y activar' }).click();
        await page.getByText('Rutina activa').first().waitFor();
        await shot(page, 'entrenamiento-activado');
      }
    );

    it(
      'calcula y activa un plan alimenticio',
      { skip: !FULL_FLOW },
      async () => {
        await page
          .getByRole('navigation', { name: 'Secciones del cliente' })
          .getByRole('link', { name: 'Alimentación' })
          .click();
        await page.waitForURL(/\/app\/clientes\/[^/]+\/nutricion\/?$/);
        await page.getByRole('button', { name: /Crear con asistente/ }).click();

        await page.getByRole('button', { name: 'Mujer', exact: true }).click();
        const applyBtn = page.getByRole('button', {
          name: /Usar plan con .* comidas y alimentos/,
        });
        await applyBtn.waitFor();
        await applyBtn.click();

        await page.locator('#nutrition-plan-name').fill('Plan Nutricional E2E');
        await page.getByRole('button', { name: 'Guardar y activar' }).click();
        await page.getByText('Plan alimenticio activado.').waitFor();
        await page.getByText('Plan alimenticio activo').first().waitFor();
        await shot(page, 'nutricion-activada');
      }
    );

    it(
      'recorre seguimiento, rutinas, alimentos, suscripción y perfil',
      { skip: !FULL_FLOW },
      async () => {
        await page
          .getByRole('navigation', { name: 'Secciones del cliente' })
          .getByRole('link', { name: 'Seguimiento' })
          .click();
        await page.waitForURL(/\/app\/clientes\/[^/]+\/seguimiento\/?$/);
        await page.getByText('Adherencia al entrenamiento').waitFor();
        await shot(page, 'seguimiento');

        await page
          .getByRole('navigation', { name: 'Panel profesional', exact: true })
          .getByRole('link', { name: 'Rutinas', exact: true })
          .click();
        await page.waitForURL(/\/app\/entrenamiento\/?$/);
        await page
          .getByRole('heading', { level: 1, name: 'Plantillas de rutina' })
          .waitFor();
        await shot(page, 'rutinas');

        await page
          .getByRole('navigation', { name: 'Panel profesional', exact: true })
          .getByRole('link', { name: 'Alimentos', exact: true })
          .click();
        await page.waitForURL(/\/app\/alimentos\/?$/);
        await page
          .getByRole('heading', { level: 1, name: 'Alimentos y recetas' })
          .waitFor();
        await page.getByRole('button', { name: /Catálogo base/ }).click();
        await shot(page, 'alimentos');

        await openAccountMenu(page);
        await page.getByRole('menuitem', { name: 'Mi suscripción' }).click();
        await page.waitForURL(/\/app\/suscripcion\/?$/);
        await page.getByText('Plan actual').waitFor();
        await shot(page, 'suscripcion');

        await openAccountMenu(page);
        await page.getByRole('menuitem', { name: 'Mi perfil' }).click();
        await page.waitForURL(/\/app\/perfil\/?$/);
        await page
          .getByRole('heading', { level: 1, name: 'Mi perfil' })
          .waitFor();
        await shot(page, 'perfil');
      }
    );

    it('cierra sesión', async () => {
      await logoutFromWorkspace(page);
      await shot(page, 'sesion-cerrada');
    });
  }
);

describe(
  'Administración y logs personalizados',
  {
    skip:
      FULL_FLOW && ADMIN_IDENTIFIER && ADMIN_PASSWORD
        ? false
        : 'Solo se ejecuta en recorrido completo local con cuenta admin QA.',
  },
  () => {
    let page;

    before(async () => {
      page = await newPage();
    });

    after(async () => {
      await page?.context().close();
    });

    it('muestra en el explorador los logs personalizados con usuario, hora y acción', async () => {
      await fillLogin(page, ADMIN_IDENTIFIER, ADMIN_PASSWORD);
      await page.waitForURL(/\/admin\/?$/);

      await page
        .getByRole('navigation', { name: 'Administración', exact: true })
        .getByRole('link', { name: 'Observabilidad', exact: true })
        .click();
      await page.waitForURL(/\/admin\/observabilidad\/?$/);

      await page
        .locator('select[aria-label="Ambiente de observabilidad"]')
        .selectOption(OBSERVABILITY_ENV);
      await page.getByRole('tab', { name: 'Explorador de logs' }).click();

      const waitForLogsIdle = async () => {
        await sleep(80);
        await page.waitForFunction(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(
            (b) => b.textContent?.includes('Actualizar')
          );
          return Boolean(btn && !btn.disabled);
        });
      };

      const actorInput = page.getByLabel('Usuario', { exact: true });
      await actorInput.fill(PRO_IDENTIFIER);
      await waitForLogsIdle();

      const refreshBtn = page.getByRole('button', { name: 'Actualizar' });
      let foundLogout = false;
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        if (
          await page.getByText('Cerró sesión en la Web').first().isVisible()
        ) {
          foundLogout = true;
          break;
        }
        await sleep(1000);
        await refreshBtn.click();
        await waitForLogsIdle();
      }
      assert.ok(
        foundLogout,
        'Debe persistirse el log de cierre de sesión del profesional.'
      );

      const searchInput = page.getByLabel('Búsqueda libre', { exact: true });
      const expectedActions = [
        'Registró un nuevo cliente',
        'Registró una evaluación física',
        'Activó un plan de entrenamiento para el cliente',
        'Activó un plan alimenticio para el cliente',
        'Cerró sesión en la Web',
      ];
      for (const action of expectedActions) {
        await searchInput.fill(action);
        await waitForLogsIdle();
        await page.getByText(action).first().waitFor();
      }

      await searchInput.fill('Inició sesión en la Web');
      await waitForLogsIdle();
      await page.getByText('Inició sesión en la Web').first().waitFor();
      await page.getByText(`@${PRO_IDENTIFIER}`).first().waitFor();

      await page.getByRole('button', { name: 'Inspeccionar' }).first().click();
      await page.getByText('Log personalizado').waitFor();
      await page
        .getByText(/\[CouchOneFit\]/)
        .first()
        .waitFor();
      await shot(page, 'logs-personalizados');

      await logoutFromWorkspace(page);
    });
  }
);

it('la Web no lanzó errores de JavaScript', () => {
  assert.deepEqual(pageErrors, []);
});
