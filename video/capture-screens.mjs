#!/usr/bin/env node
// Captures the real RepairWise screens at iPhone resolution (390×844 @3x) for the
// film. Uses ?preview=, so no identity or events reach Flagsmith.
// Needs the app running: npm start
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { launch, sleep } from './cdp.mjs';

const APP = process.env.APP_URL ?? 'http://localhost:3000';
const OUT = resolve(import.meta.dirname, 'assets');
const W = 390;
const H = 844;

const page = await launch({ width: W, height: H });
await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 3, mobile: true });

async function shot(name, { fullPage = false } = {}) {
  await sleep(700); // let entrance animations finish
  // Show the badge participants see (from the repair_scenario flag), not the demo "Preview" one.
  await page.eval(`(() => {
    const badge = document.querySelector('.pill-badge.preview');
    if (badge) {
      badge.className = 'pill-badge';
      badge.textContent = JSON.parse(window.flagsmith.getValue('repair_scenario')).copy.badge;
    }
    return true;
  })()`);
  let clip;
  if (fullPage) {
    const height = await page.eval('document.documentElement.scrollHeight');
    clip = { x: 0, y: 0, width: W, height, scale: 1 };
  }
  const { data } = await page.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: fullPage,
    ...(clip ? { clip } : {}),
  });
  writeFileSync(resolve(OUT, `${name}.png`), Buffer.from(data, 'base64'));
  console.log(`✓ assets/${name}.png${fullPage ? ' (full page)' : ''}`);
}

async function waitFor(selector) {
  for (let i = 0; i < 100; i++) {
    if (await page.eval(`!!document.querySelector(${JSON.stringify(selector)})`)) return;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${selector}`);
}

// Clicks the primary button and waits for the next screen to replace it.
async function next(nextSelector) {
  await page.eval(`document.querySelector('.dock .btn.primary').click()`);
  await waitFor(nextSelector);
}

for (const layout of ['price_only', 'comparison']) {
  await page.goto(`${APP}/?preview=${layout}`);
  await waitFor('.dock .btn.primary');
  await page.eval('document.fonts.ready.then(() => true)');
  if (layout === 'price_only') await shot('intro');
  await next('.place');
  await shot(`quote-${layout}`, { fullPage: layout === 'comparison' });
  if (layout === 'comparison') {
    await next('.done-mark');
    await shot('done');
  }
}

await page.close();
