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

const RUN_TAG = crypto.randomBytes(3).toString('hex');
const REG_USERNAME = `qa.reg.${RUN_TAG}`;
const REG_FULL_NAME = `Entrenador Registro E2E ${RUN_TAG}`;
const REG_PASSWORD = `ClaveRegistroE2E.${RUN_TAG}!`;
const RECOVERED_PASSWORD = `NuevaClaveRecE2E.${RUN_TAG}!`;

const pageErrors = [];
let browser;
let shotCount = 0;
let createdClientName = `Sofía Morales E2E ${RUN_TAG}`;
let recoveryCode = '';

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

describe('Sitio público, registro y seguridad', () => {
  it('carga inicio, planes, aviso de privacidad y página 404', async () => {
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

    await page.goto(url('/ruta-inexistente-e2e'));
    await page.getByText('Error 404', { exact: true }).waitFor();
    await page
      .getByRole('heading', {
        level: 1,
        name: 'Esta página no está disponible.',
      })
      .waitFor();
    await shot(page, 'error-404');
    await page.getByRole('link', { name: /Volver al inicio/ }).click();
    await page.waitForURL(/\/$/);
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

  it(
    'registra un nuevo profesional y realiza su contratación inicial simulada',
    { skip: !FULL_FLOW },
    async () => {
      const page = await newPage();
      await page.goto(url('/registro'));
      await page
        .getByRole('heading', { level: 1, name: 'Crea tu cuenta profesional.' })
        .waitFor();

      await page.locator('input[name="fullName"]').fill(REG_FULL_NAME);
      await page.locator('input[name="username"]').fill(REG_USERNAME);
      await page.locator('input[name="phone"]').fill('5512345678');
      await page
        .locator('input[name="email"]')
        .fill(`${REG_USERNAME}@example.com`);
      await page
        .locator('input[name="emailConfirmation"]')
        .fill(`${REG_USERNAME}@example.com`);
      await page.locator('input[name="password"]').fill(REG_PASSWORD);
      await page
        .locator('input[name="passwordConfirmation"]')
        .fill(REG_PASSWORD);

      const planSelect = page.locator('select[name="planInterestId"]');
      await page.waitForFunction(() => {
        const el = document.querySelector('select[name="planInterestId"]');
        return Boolean(
          el && !el.hasAttribute('disabled') && el.options.length > 1
        );
      });
      await planSelect.selectOption({ index: 1 });
      await page.locator('input[name="acceptsNotice"]').check();

      await page.getByRole('button', { name: 'Crear mi cuenta' }).click();
      await page.getByText('Registro completado', { exact: true }).waitFor();
      await page
        .getByRole('heading', { level: 2, name: 'Tu cuenta está lista.' })
        .waitFor();
      await shot(page, 'registro-completado');

      await page.getByRole('link', { name: /Ir al acceso/ }).click();
      await page.waitForURL(/\/acceso/);
      await page.getByLabel('Usuario o correo').fill(REG_USERNAME);
      await page.locator('#access-password').fill(REG_PASSWORD);
      await page.getByRole('button', { name: 'Iniciar sesión' }).click();
      await page.waitForURL(/\/app\/suscripcion\/?$/);

      const contractBtn = page
        .getByRole('button', { name: 'Contratar este plan' })
        .first();
      await contractBtn.waitFor();
      await contractBtn.click();

      const confirmPayBtn = page.getByRole('button', {
        name: /Confirmar pago de/,
      });
      await confirmPayBtn.waitFor();
      await confirmPayBtn.click();

      await page
        .getByRole('heading', { level: 3, name: 'Comprobante de pago' })
        .waitFor({ timeout: 25000 });
      await shot(page, 'registro-checkout');

      await page.getByRole('button', { name: 'Volver a los planes' }).click();
      await page.getByText('Activa', { exact: true }).first().waitFor();
      await logoutFromWorkspace(page);
      await page.context().close();
    }
  );
});

describe(
  'Panel profesional completo',
  {
    skip:
      PRO_IDENTIFIER && PRO_PASSWORD
        ? false
        : 'Faltan E2E_PRO_IDENTIFIER y E2E_PRO_PASSWORD.',
  },
  () => {
    let page;
    let clientName = createdClientName;
    let clientUrl = '';
    const templateName = `Plantilla Fuerza E2E ${RUN_TAG}`;
    const foodName = `Yogurt Proteico E2E ${RUN_TAG}`;
    const recipeName = `Bowl Avena E2E ${RUN_TAG}`;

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
      'registra un cliente, busca, genera/revoca invitación e inactiva/reactiva expediente',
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

        const extraMeasures = page.locator('summary', {
          hasText: 'Medidas base opcionales',
        });
        await extraMeasures.click();
        await page.getByLabel('Cintura (cm)').fill('75');
        await page.getByLabel('Cadera (cm)').fill('96.5');

        await page
          .getByLabel('Objetivo (opcional)')
          .selectOption('Recomposición corporal');
        await page.getByRole('button', { name: 'Crear expediente' }).click();
        await page
          .getByText('El expediente se guardó correctamente.')
          .waitFor();
        await shot(page, 'cliente-creado');

        await page.getByLabel('Buscar por nombre u objetivo').fill(clientName);
        await page.getByRole('button', { name: 'Buscar' }).click();
        const clientCard = page.locator('li', { hasText: clientName }).first();
        await clientCard.waitFor();

        await clientCard
          .getByRole('button', { name: 'Generar invitación' })
          .click();
        await clientCard.getByText(`Invitación para ${clientName}`).waitFor();
        const inviteCode = await clientCard
          .getByLabel('Código de invitación')
          .inputValue();
        assert.ok(
          inviteCode.length > 0,
          'Debe generarse un código de invitación.'
        );
        await shot(page, 'invitacion-movil');
        await clientCard
          .getByRole('button', { name: 'Ocultar código' })
          .click();
        await clientCard
          .getByRole('button', { name: 'Revocar invitación' })
          .click();
        await clientCard
          .getByRole('button', { name: 'Generar invitación' })
          .waitFor();

        await clientCard.locator('details.client-row-more summary').click();
        await clientCard
          .getByRole('button', { name: 'Inactivar expediente' })
          .click();
        const dialog = page.getByRole('dialog');
        await dialog.waitFor();
        await dialog
          .getByRole('heading', {
            name: 'Confirmar inactivación del expediente',
          })
          .waitFor();
        await dialog
          .getByRole('button', { name: 'Confirmar inactivación' })
          .click();
        await page
          .getByText(`El expediente de ${clientName} está inactivo.`)
          .waitFor();
        await shot(page, 'expediente-inactivado');

        await clientCard.locator('details.client-row-more summary').click();
        await clientCard
          .getByRole('button', { name: 'Reactivar expediente' })
          .click();
        await dialog.waitFor();
        await dialog
          .getByRole('button', { name: 'Confirmar reactivación' })
          .click();
        await page
          .getByText(`El expediente de ${clientName} está activo.`)
          .waitFor();
      }
    );

    it('abre el expediente del cliente', async () => {
      if (FULL_FLOW) {
        const clientCard = page.locator('li', { hasText: clientName }).first();
        await clientCard.getByRole('link', { name: 'Abrir ficha' }).click();
      } else {
        const link = page.locator('li h3 a[href^="/app/clientes/"]').first();
        clientName = (await link.innerText()).trim();
        await link.click();
      }
      await page.waitForURL(/\/app\/clientes\/[^/]+$/);
      const title = page.getByRole('heading', { level: 1 });
      await title.waitFor();
      assert.equal((await title.innerText()).trim(), clientName);
      clientUrl = page.url();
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

    it(
      'registra evaluaciones físicas (perímetros y pliegues JP3) y revisa evolución',
      { skip: !FULL_FLOW },
      async () => {
        await page
          .getByRole('navigation', { name: 'Secciones del cliente' })
          .getByRole('link', { name: 'Evaluación' })
          .click();
        await page.waitForURL(/\/app\/clientes\/[^/]+\/evaluacion\/?$/);
        await page.getByRole('link', { name: 'Nueva evaluación' }).click();
        await page.waitForURL(/\/app\/clientes\/[^/]+\/evaluacion\/nueva\/?$/);

        const sevenDaysAgo = new Date(
          Date.now() - 7 * 86400000
        ).toLocaleDateString('en-CA');
        await page.locator('#assessment-effectiveDate').fill(sevenDaysAgo);
        await page.locator('#assessment-weightKg').fill('66.5');
        await page.locator('#assessment-heightCm').fill('168');
        await page.locator('#assessment-waistCm').fill('75.0');
        await page.locator('#assessment-hipCm').fill('96.5');
        await page.getByRole('button', { name: 'Guardar evaluación' }).click();
        await page
          .getByText('La evaluación se guardó correctamente.')
          .first()
          .waitFor();
        await shot(page, 'evaluacion-perimetros');

        await page
          .getByRole('navigation', { name: 'Secciones del cliente' })
          .getByRole('link', { name: 'Evaluación' })
          .click();
        await page.waitForURL(/\/app\/clientes\/[^/]+\/evaluacion\/?$/);
        await page.getByRole('link', { name: 'Nueva evaluación' }).click();
        await page.waitForURL(/\/app\/clientes\/[^/]+\/evaluacion\/nueva\/?$/);

        await page.getByRole('button', { name: /Pliegues cutáneos/ }).click();
        await page
          .getByLabel('Ecuación para el % de grasa')
          .selectOption('female');
        await page.locator('#assessment-weightKg').fill('65.8');
        await page.locator('#assessment-heightCm').fill('168');
        await page.locator('#assessment-tricepsSkinfoldMm').fill('16');
        await page.locator('#assessment-suprailiacSkinfoldMm').fill('14');
        await page.locator('#assessment-thighSkinfoldMm').fill('20');
        await page.getByRole('button', { name: 'Guardar evaluación' }).click();
        await page
          .getByText('La evaluación se guardó correctamente.')
          .first()
          .waitFor();
        await shot(page, 'evaluacion-pliegues');

        await page
          .getByRole('navigation', { name: 'Secciones del cliente' })
          .getByRole('link', { name: 'Evaluación' })
          .click();
        await page.waitForURL(/\/app\/clientes\/[^/]+\/evaluacion\/?$/);
        await page.getByText('2 registros confirmados').waitFor();
        await shot(page, 'evolucion-antropometrica');

        await page.getByRole('tab', { name: /Historial de sesiones/ }).click();
        await page.getByText('2 registros confirmados').waitFor();
      }
    );

    it(
      'crea una plantilla de rutina, la asigna al cliente y activa el plan',
      { skip: !FULL_FLOW },
      async () => {
        await page
          .getByRole('navigation', { name: 'Panel profesional', exact: true })
          .getByRole('link', { name: 'Rutinas', exact: true })
          .click();
        await page.waitForURL(/\/app\/entrenamiento\/?$/);
        await page
          .getByRole('heading', { level: 1, name: 'Plantillas de rutina' })
          .waitFor();

        await page.getByRole('button', { name: /Nueva plantilla/ }).click();
        await page
          .locator('input[placeholder="Ej. Fuerza 4 días"]')
          .fill(templateName);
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

        await page.getByRole('button', { name: 'Guardar plantilla' }).click();
        await page.getByText('Todo guardado').waitFor();
        await shot(page, 'plantilla-rutina');

        await page.getByRole('button', { name: 'Asignar a cliente' }).click();
        const modal = page.getByRole('dialog');
        await modal.waitFor();
        await modal
          .locator('input[placeholder="Buscar cliente…"]')
          .fill(clientName);
        await modal
          .getByRole('button', { name: new RegExp(clientName) })
          .click();

        await page.waitForURL(/\/app\/clientes\/[^/]+\/entrenamiento\/?$/);
        await page.getByRole('button', { name: 'Revisar y activar' }).click();
        await page.getByRole('button', { name: 'Guardar y activar' }).click();
        await page.getByText('Rutina activa').first().waitFor();
        await shot(page, 'entrenamiento-activado');

        const trainingTabs = page.getByRole('tablist', {
          name: 'Secciones de entrenamiento',
        });
        await trainingTabs.getByRole('tab', { name: /Rutina/ }).click();
        await trainingTabs.getByRole('tab', { name: /Registros/ }).click();
        await trainingTabs.getByRole('tab', { name: /Historial/ }).click();
      }
    );

    it(
      'gestiona biblioteca de alimentos y recetas (crea, consulta catálogo y archiva)',
      { skip: !FULL_FLOW },
      async () => {
        await page
          .getByRole('navigation', { name: 'Panel profesional', exact: true })
          .getByRole('link', { name: 'Alimentos', exact: true })
          .click();
        await page.waitForURL(/\/app\/alimentos\/?$/);
        await page
          .getByRole('heading', { level: 1, name: 'Alimentos y recetas' })
          .waitFor();

        await page
          .getByRole('button', { name: 'Nuevo alimento' })
          .first()
          .click();
        await page.getByLabel('Nombre', { exact: true }).fill(foodName);
        await page.getByLabel('Energía (kcal)').fill('120');
        await page.getByLabel('Proteína (g)').fill('15');
        await page.getByLabel('Carbohidratos (g)').fill('8');
        await page.getByLabel('Grasa (g)').fill('3');
        await page
          .getByRole('button', { name: 'Guardar en mi biblioteca' })
          .click();
        await page.getByText(`Guardaste «${foodName}»`).waitFor();
        await shot(page, 'alimento-propio');

        await page
          .getByRole('button', { name: 'Nueva receta' })
          .first()
          .click();
        await page.getByLabel('Nombre', { exact: true }).fill(recipeName);
        await page
          .getByRole('button', { name: /Agregar ingredientes/ })
          .click();
        const pickerModal = page.getByRole('dialog');
        await pickerModal.waitFor();
        await pickerModal.locator('.nutrition-food-card').first().click();
        await pickerModal.getByRole('button', { name: /^Listo \(/ }).click();
        await page
          .getByRole('textbox', { name: 'Pasos de preparación', exact: true })
          .fill('Mezclar los ingredientes y servir frío.');
        await page
          .getByRole('button', { name: 'Guardar en mi biblioteca' })
          .click();
        await page.getByText(`Guardaste «${recipeName}»`).waitFor();
        await shot(page, 'receta-propia');

        await page.getByRole('button', { name: /^Catálogo base/ }).click();
        await shot(page, 'alimentos-catalogo');

        await page.getByRole('button', { name: /^Mis alimentos/ }).click();
        const foodRow = page.locator('tr', { hasText: foodName });
        await foodRow.waitFor();
        await foodRow.getByRole('button', { name: 'Archivar' }).click();
        const confirm = page.getByRole('dialog');
        await confirm.waitFor();
        await confirm.getByRole('button', { name: 'Archivar' }).click();
        await page.getByText(`Archivaste «${foodName}».`).waitFor();
      }
    );

    it(
      'calcula y activa un plan alimenticio para el cliente',
      { skip: !FULL_FLOW },
      async () => {
        await page.goto(`${clientUrl}/nutricion`);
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
      'consulta seguimiento y actualiza visibilidad compartida con el cliente',
      { skip: !FULL_FLOW },
      async () => {
        await page
          .getByRole('navigation', { name: 'Secciones del cliente' })
          .getByRole('link', { name: 'Seguimiento' })
          .click();
        await page.waitForURL(/\/app\/clientes\/[^/]+\/seguimiento\/?$/);
        await page.getByText('Adherencia al entrenamiento').waitFor();

        await page.getByRole('button', { name: '7 días', exact: true }).click();
        await page
          .getByRole('button', { name: '4 semanas', exact: true })
          .click();

        await page.getByLabel(/Evolución de medidas/).click();
        await page
          .locator('section', {
            hasText: 'Información compartida con el cliente',
          })
          .getByRole('button', { name: 'Guardar', exact: true })
          .click();
        await page
          .getByText('Listo. El cliente verá el cambio en su próxima consulta.')
          .waitFor();
        await shot(page, 'seguimiento-visibilidad');
      }
    );

    it(
      'ejecuta ciclo de suscripción (upgrade simulado, renovación y downgrade)',
      { skip: !FULL_FLOW },
      async () => {
        await openAccountMenu(page);
        await page.getByRole('menuitem', { name: 'Mi suscripción' }).click();
        await page.waitForURL(/\/app\/suscripcion\/?$/);
        await page.getByText('Plan actual').waitFor();

        await page
          .getByRole('button', { name: 'Subir a este plan' })
          .first()
          .click();
        await page.getByRole('button', { name: /Confirmar pago de/ }).click();
        await page
          .getByRole('heading', { level: 3, name: 'Comprobante de pago' })
          .waitFor({ timeout: 25000 });
        await shot(page, 'suscripcion-upgrade');
        await page.getByRole('button', { name: 'Volver a los planes' }).click();

        await page
          .getByRole('button', { name: 'Cancelar al final del periodo' })
          .click();
        await page.getByText(/Renovación cancelada:/).waitFor();
        await page.getByRole('button', { name: 'Mantener mi plan' }).click();
        await page
          .getByText('La renovación automática sigue activa.')
          .waitFor();

        const downgradeSelect = page.locator(
          'select[aria-label="Plan al que bajar"]'
        );
        const basicValue = await downgradeSelect.evaluate((el) => {
          const opt = Array.from(el.options).find((o) =>
            o.text.includes('Básico 10')
          );
          return opt ? opt.value : '';
        });
        assert.ok(
          basicValue,
          'Debe existir la opción Básico 10 para bajar de plan.'
        );
        await downgradeSelect.selectOption(basicValue);
        await page
          .getByRole('button', { name: /Confirmar cambio a Básico 10/ })
          .click();
        await page.getByText(/Tu plan cambió\./).waitFor();
        await shot(page, 'suscripcion-ciclo');
      }
    );

    it(
      'recorre pendientes offline, recuperación profesional y perfil con cambio de tema',
      { skip: !FULL_FLOW },
      async () => {
        await openAccountMenu(page);
        await page
          .getByRole('menuitem', { name: 'Pendientes de enviar' })
          .click();
        await page.waitForURL(/\/app\/pendientes\/?$/);
        await page
          .getByText('No tienes cambios pendientes de enviar.')
          .waitFor();
        await shot(page, 'pendientes');

        await page.goto(url('/app/recuperacion'));
        await page.waitForURL(/\/app\/recuperacion\/?$/);
        await page
          .getByRole('heading', { level: 1, name: 'Recuperación asistida' })
          .waitFor();
        await shot(page, 'recuperacion-pro');

        await openAccountMenu(page);
        await page.getByRole('menuitem', { name: 'Mi perfil' }).click();
        await page.waitForURL(/\/app\/perfil\/?$/);
        await page
          .getByRole('heading', { level: 1, name: 'Mi perfil' })
          .waitFor();

        await page.locator('label', { hasText: 'Oscuro' }).click();
        await page.waitForFunction(
          () =>
            document.documentElement.classList.contains('dark') ||
            document.documentElement.dataset.theme === 'dark'
        );
        await shot(page, 'perfil-oscuro');
        await page.locator('label', { hasText: 'Claro' }).click();
      }
    );

    it('cierra sesión', async () => {
      await logoutFromWorkspace(page);
      await shot(page, 'sesion-cerrada');
    });
  }
);

describe(
  'Administración completa, recuperación y logs personalizados',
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

    it('inicia sesión admin y recorre inicio, profesionales y soporte solo lectura', async () => {
      await fillLogin(page, ADMIN_IDENTIFIER, ADMIN_PASSWORD);
      await page.waitForURL(/\/admin\/?$/);
      await page
        .getByRole('heading', { level: 1, name: `Hola, ${ADMIN_IDENTIFIER}.` })
        .waitFor();
      await shot(page, 'admin-inicio');

      await page
        .getByRole('navigation', { name: 'Administración', exact: true })
        .getByRole('link', { name: 'Profesionales', exact: true })
        .click();
      await page.waitForURL(/\/admin\/profesionales\/?$/);
      await page.getByLabel('Buscar por nombre o correo').fill(REG_FULL_NAME);
      await page.locator('tr', { hasText: REG_FULL_NAME }).waitFor();
      await shot(page, 'admin-profesionales');

      await page.getByRole('tab', { name: 'Soporte a clientes' }).click();
      await page.getByLabel('Buscar cliente').fill(createdClientName);
      await page.getByRole('button', { name: 'Buscar' }).click();
      await page
        .getByRole('button', { name: createdClientName })
        .first()
        .click();
      await page
        .getByLabel('Motivo (obligatorio)')
        .fill('Auditoría de soporte E2E');
      await page
        .getByRole('button', { name: 'Ver expediente (solo lectura)' })
        .click();
      await page.getByText('Recomposición corporal').waitFor();
      await page
        .getByText(new RegExp(`consultó a ${createdClientName}`))
        .waitFor();
      await shot(page, 'admin-soporte');
      await page.getByRole('button', { name: 'Cerrar detalle' }).click();
    });

    it('administra el catálogo de planes SaaS (crea y edita un plan)', async () => {
      const testPlanName = `Plan E2E ${RUN_TAG}`;
      await page
        .getByRole('navigation', { name: 'Administración', exact: true })
        .getByRole('link', { name: 'Planes', exact: true })
        .click();
      await page.waitForURL(/\/admin\/planes\/?$/);

      await page.getByRole('button', { name: 'Nuevo plan' }).click();
      await page.getByLabel('Nombre del plan (Ej. Pro 30)').fill(testPlanName);
      await page.getByLabel('Precio (MXN)').fill('799');
      await page.getByLabel('Límite de clientes activos').fill('15');
      await page.getByLabel('Disponible para nuevas asignaciones').uncheck();
      await page.getByRole('button', { name: 'Crear plan' }).click();

      const planRow = page.locator('tr', { hasText: testPlanName });
      await planRow.waitFor();
      await shot(page, 'admin-planes');

      await planRow.getByRole('button', { name: 'Editar' }).click();
      await page.getByLabel('Precio (MXN)').fill('849');
      await page.getByRole('button', { name: 'Guardar cambios' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.waitFor();
      await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
      await planRow.getByText(/\$849(?:\.00)? MXN/).waitFor();
    });

    it('consulta cuenta admin y genera código de recuperación asistida', async () => {
      await openAccountMenu(page);
      await page.getByRole('menuitem', { name: 'Mi cuenta' }).click();
      await page.waitForURL(/\/admin\/perfil\/?$/);
      await page.getByText('Administrador central').waitFor();
      await shot(page, 'admin-perfil');

      await openAccountMenu(page);
      await page
        .getByRole('menuitem', { name: 'Recuperación asistida' })
        .click();
      await page.waitForURL(/\/admin\/recuperacion\/?$/);

      const accountSelect = page.locator('select[name="userId"]');
      await accountSelect.waitFor();
      await accountSelect.selectOption({ label: REG_USERNAME });
      await page.getByLabel('Tu contraseña actual').fill(ADMIN_PASSWORD);
      await page.locator('input[name="identityVerified"]').check();
      await page
        .getByRole('button', { name: 'Generar código de recuperación' })
        .click();

      const codeInput = page.getByLabel('Código de recuperación');
      await codeInput.waitFor();
      recoveryCode = await codeInput.inputValue();
      assert.match(recoveryCode, /^[A-Za-z0-9_-]{43}$/);
      await shot(page, 'admin-recuperacion');
    });

    it('recorre todas las pestañas de Observabilidad, ejecuta pruebas manuales y verifica logs personalizados', async () => {
      await page
        .getByRole('navigation', { name: 'Administración', exact: true })
        .getByRole('link', { name: 'Observabilidad', exact: true })
        .click();
      await page.waitForURL(/\/admin\/observabilidad\/?$/);

      await page
        .locator('select[aria-label="Ambiente de observabilidad"]')
        .selectOption(OBSERVABILITY_ENV);

      await page
        .locator('select[aria-label="Filtrar dashboard por servicio"]')
        .waitFor();
      await shot(page, 'obs-dashboard');

      await page.getByRole('tab', { name: 'SLI', exact: true }).click();
      await page.getByRole('button', { name: 'Nuevo SLI' }).waitFor();

      await page.getByRole('tab', { name: 'SLO', exact: true }).click();
      await page.getByRole('button', { name: 'Nuevo SLO' }).waitFor();

      await page.getByRole('tab', { name: 'SLA', exact: true }).click();
      await page.getByRole('button', { name: 'Registrar SLA' }).waitFor();

      await page.getByRole('tab', { name: 'SLA v3.0', exact: true }).click();
      await page.getByText(/SLA v3\.0 · /).waitFor();
      await shot(page, 'obs-sla-v3');

      await page
        .getByRole('tab', { name: 'Pruebas automatizadas', exact: true })
        .click();
      const runChecksBtn = page.getByRole('button', {
        name: 'Ejecutar seleccionadas',
      });
      await runChecksBtn.waitFor();
      await page.waitForFunction(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Ejecutar seleccionadas')
        );
        return Boolean(btn && !btn.disabled);
      });
      await runChecksBtn.click();
      await page.getByText(/comprobaciones registradas\./).waitFor();
      await shot(page, 'obs-pruebas-manuales');

      await page.getByRole('tab', { name: 'Incidentes', exact: true }).click();
      await page
        .locator('select[aria-label="Filtrar incidentes por estado"]')
        .waitFor();

      await page.getByRole('tab', { name: 'Reportes', exact: true }).click();
      await page.getByRole('button', { name: 'Descargar Markdown' }).waitFor();
      await shot(page, 'obs-reportes');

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
        'Generó código de vinculación para cliente',
        'Cambió el estado del expediente del cliente',
        'Registró una evaluación física',
        'Creó o actualizó una plantilla de entrenamiento',
        'Activó un plan de entrenamiento para el cliente',
        'Registró un alimento o receta en su biblioteca',
        'Activó un plan alimenticio para el cliente',
        'Actualizó visibilidad del seguimiento del cliente',
        'Confirmó pago de suscripción',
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

    it('canjea el código en /recuperar e inicia sesión con la nueva contraseña', async () => {
      assert.ok(
        recoveryCode,
        'Debe existir un código de recuperación emitido por administración.'
      );
      await page.goto(url('/recuperar'));
      await page
        .getByRole('heading', { level: 1, name: 'Recupera tu acceso' })
        .waitFor();
      await page.locator('input[name="code"]').fill(recoveryCode);
      await page.locator('input[name="password"]').fill(RECOVERED_PASSWORD);
      await page
        .locator('input[name="passwordConfirmation"]')
        .fill(RECOVERED_PASSWORD);
      await page
        .getByRole('button', { name: 'Guardar nueva contraseña' })
        .click();
      await page.getByText(/Contraseña actualizada\./).waitFor();
      await shot(page, 'recuperacion-completada');

      await page.getByRole('link', { name: 'Volver al acceso' }).click();
      await page.waitForURL(/\/acceso\/?$/);
      await page.getByLabel('Usuario o correo').fill(REG_USERNAME);
      await page.locator('#access-password').fill(RECOVERED_PASSWORD);
      await page.getByRole('button', { name: 'Iniciar sesión' }).click();
      await page.waitForURL(/\/app\/?$/);
      await shot(page, 'login-tras-recuperacion');
      await logoutFromWorkspace(page);
    });
  }
);

it('la Web no lanzó errores de JavaScript', () => {
  assert.deepEqual(pageErrors, []);
});
