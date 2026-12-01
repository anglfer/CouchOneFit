import { main } from './test-all.mjs';

process.env.E2E_HEADED = '1';
if (!process.env.E2E_SLOW_MO) process.env.E2E_SLOW_MO = '350';

main(['--suites', 'e2e', ...process.argv.slice(2)]).then(
  (code) => {
    process.exitCode = code;
  },
  (error) => {
    console.error(error);
    process.exitCode = 2;
  }
);
