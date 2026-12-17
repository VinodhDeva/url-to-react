import { launch } from './lib.mjs';
try {
  const b = await launch();
  console.log(`Browser OK: Chromium ${b.version()}`);
  await b.close();
} catch (e) {
  console.error(`No usable browser yet: ${String(e.message).split('\n')[0]}`);
  process.exit(1);
}
