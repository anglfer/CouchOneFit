// Suite `e2e`: recorridos de navegador (Playwright). Con E2E_WEB_URL prueba esa
// Web (solo lectura); sin ella levanta API y Web locales sobre la BD de pruebas.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { startServer, waitReady } from './load-suite.mjs';
import { findFreePort, killTree } from './process.mjs';

const WEB_READY_TIMEOUT_MS = 60000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Fixture local: solo inserciones; la contraseña viaja por entorno.
function prepareFixture({ apiDir, tsxCli, databaseUrl }) {
  const username = `qa.e2e.${crypto.randomBytes(4).toString('hex')}`;
  const password = crypto.randomBytes(24).toString('base64url');
  const adminUsername = `qa.admin.${crypto.randomBytes(4).toString('hex')}`;
  const adminPassword = crypto.randomBytes(24).toString('base64url');
  const result = spawnSync(
    process.execPath,
    [tsxCli, 'scripts/prepare-access-e2e.ts'],
    {
      cwd: apiDir,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 60000,
      env: {
        ...process.env,
        TEST_DATABASE_URL: databaseUrl,
        DATABASE_URL: databaseUrl,
        QA_PROFESSIONAL_USERNAME: username,
        QA_PROFESSIONAL_PASSWORD: password,
        QA_ADMIN_USERNAME: adminUsername,
        QA_ADMIN_PASSWORD: adminPassword,
      },
    }
  );
  if (result.status !== 0) {
    throw new Error(
      `No se pudo preparar la cuenta QA del e2e: ${(result.stderr || '').trim().split(/\r?\n/)[0] || `código ${result.status}`}`
    );
  }
  return { username, password, adminUsername, adminPassword };
}

function startWeb({ webDir, port, apiPort, logFile }) {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const log = fs.createWriteStream(logFile, { flags: 'a' });
  const child = spawn(
    process.execPath,
    [
      path.join(webDir, 'node_modules', 'vite', 'bin', 'vite.js'),
      '--port',
      String(port),
      '--strictPort',
      '--host',
      '127.0.0.1',
    ],
    {
      cwd: webDir,
      env: {
        ...process.env,
        VITE_API_PROXY_TARGET: `http://127.0.0.1:${apiPort}`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      detached: process.platform !== 'win32',
    }
  );
  child.stdout.pipe(log, { end: false });
  child.stderr.pipe(log, { end: false });
  child.once('close', () => log.end());
  return child;
}

async function waitWebReady(base, child) {
  const started = Date.now();
  while (Date.now() - started < WEB_READY_TIMEOUT_MS) {
    if (child.exitCode !== null) return false;
    try {
      const response = await fetch(`${base}/`, {
        signal: AbortSignal.timeout(2000),
      });
      await response.arrayBuffer();
      if (response.status === 200) return true;
    } catch {
      // Vite aún no escucha.
    }
    await sleep(250);
  }
  return false;
}

export async function runE2eSuite({
  repoRoot,
  runDir,
  databaseUrl,
  databaseBlockReason,
  runNodeSuite,
  block,
  fail,
  listTestFiles,
}) {
  const webDir = path.join(repoRoot, 'apps', 'web');
  const apiDir = path.join(repoRoot, 'apps', 'api');
  const tsxCli = path.join(apiDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  if (!fs.existsSync(path.join(webDir, 'node_modules', 'playwright-core'))) {
    block(
      'e2e',
      'Falta playwright-core en apps/web (npm --prefix apps/web ci).'
    );
    return;
  }
  const files = listTestFiles(webDir, 'e2e', '.test.mjs');
  const artifacts = { E2E_ARTIFACTS_DIR: path.join(runDir, 'e2e') };

  if (process.env.E2E_WEB_URL) {
    await runNodeSuite(
      'e2e',
      webDir,
      ['--test', '--test-concurrency=1'],
      files,
      {
        ...artifacts,
        E2E_PRO_IDENTIFIER:
          process.env.E2E_PRO_IDENTIFIER ??
          process.env.SYNTHETIC_PRO_IDENTIFIER,
        E2E_PRO_PASSWORD:
          process.env.E2E_PRO_PASSWORD ?? process.env.SYNTHETIC_PRO_PASSWORD,
      }
    );
    return;
  }

  const reason =
    databaseBlockReason(databaseUrl) ??
    (fs.existsSync(tsxCli)
      ? null
      : 'Faltan dependencias de apps/api (ejecuta npm --prefix apps/api ci).');
  if (reason) {
    block('e2e', reason);
    return;
  }

  let api = null;
  let web = null;
  try {
    let fixture;
    try {
      fixture = prepareFixture({ apiDir, tsxCli, databaseUrl });
    } catch (error) {
      fail(
        'Preparación de la cuenta QA del e2e',
        error instanceof Error ? error.message : String(error)
      );
      return;
    }
    const apiPort = await findFreePort();
    const webPort = await findFreePort();
    const apiBase = `http://127.0.0.1:${apiPort}`;
    const webBase = `http://127.0.0.1:${webPort}`;
    api = startServer({
      apiDir,
      tsxCli,
      logFile: path.join(runDir, 'suites', 'e2e-api.log'),
      env: {
        ...process.env,
        PORT: String(apiPort),
        DATABASE_URL: databaseUrl,
        // Secreto efímero: no se escribe en disco ni en logs.
        AUTH_JWT_SECRET: crypto.randomBytes(48).toString('base64'),
        NODE_ENV: 'test',
        OBSERVABILITY_ENV: 'local',
        LOG_DIR: path.join(runDir, 'api-logs', 'e2e'),
        LOG_LEVEL: 'info',
        CORS_ORIGIN: webBase,
      },
    });
    if ((await waitReady(apiBase, 65000, api)) === null) {
      fail(
        'Arranque de la API para el e2e',
        'La API no respondió 200 en /api/health/ready dentro de 65 s.'
      );
      return;
    }
    web = startWeb({
      webDir,
      port: webPort,
      apiPort,
      logFile: path.join(runDir, 'suites', 'e2e-web.log'),
    });
    if (!(await waitWebReady(webBase, web))) {
      fail(
        'Arranque de la Web para el e2e',
        'Vite no respondió 200 en / dentro de 60 s.'
      );
      return;
    }
    await runNodeSuite(
      'e2e',
      webDir,
      ['--test', '--test-concurrency=1'],
      files,
      {
        ...artifacts,
        E2E_WEB_URL: webBase,
        E2E_PRO_IDENTIFIER: fixture.username,
        E2E_PRO_PASSWORD: fixture.password,
        E2E_ADMIN_IDENTIFIER: fixture.adminUsername,
        E2E_ADMIN_PASSWORD: fixture.adminPassword,
        E2E_FULL_FLOW: '1',
        E2E_OBSERVABILITY_ENV: 'local',
      }
    );
  } finally {
    killTree(web);
    killTree(api);
  }
}
